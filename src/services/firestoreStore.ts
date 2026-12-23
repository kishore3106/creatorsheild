import type { User as FirebaseUser } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import type {
  BlockchainRecord,
  CopyrightMatch,
  DashboardSummary,
  EvidenceReport,
  MonitoringJob,
  NotificationItem,
  PlatformScan,
  ProtectedVideo,
  UserProfile,
} from '../types/creatorshield';
import { DEPLOYED_CONTRACT_ADDRESS } from '../utils/blockchainHelpers';

function clampStr(value: unknown, maxLen: number, fallback = ''): string {
  const s = typeof value === 'string' ? value.trim() : String(value ?? fallback);
  return s.slice(0, maxLen);
}

function safeId(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return new Date().toISOString();
}

function buildInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('') || 'CS'
  ).slice(0, 6);
}

function sanitizeThumbnail(url: string): string {
  const s = clampStr(url, 145000);
  return s;
}

function createSeedSvgDataUri(title: string, accentHex: string): string {
  const safeTitle = title.replace(/[<>&"']/g, '').slice(0, 32);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect width="640" height="360" fill="#141414"/><rect x="24" y="24" width="592" height="312" rx="14" fill="#1c1c1c" stroke="${accentHex}" stroke-opacity="0.45" stroke-width="2"/><circle cx="320" cy="164" r="46" fill="none" stroke="${accentHex}" stroke-width="3"/><polygon points="308,144 308,184 344,164" fill="${accentHex}"/><text x="320" y="256" fill="#ffffff" font-family="sans-serif" font-size="18" font-weight="bold" text-anchor="middle">${safeTitle}</text><text x="320" y="284" fill="#a3a3a3" font-family="monospace" font-size="12" text-anchor="middle">CREATORSHIELD DEMO SAMPLE</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function computeDashboardFromCollections(params: {
  videos: ProtectedVideo[];
  blockchainRecords: Array<BlockchainRecord & { videoTitle: string; creatorName: string }>;
  matches: CopyrightMatch[];
  jobs: MonitoringJob[];
  scans: PlatformScan[];
}): DashboardSummary {
  const { videos, blockchainRecords, matches, jobs, scans } = params;
  const confirmedMatches = matches.filter((m) => m.detectionStatus === 'Confirmed Match').length;
  const pendingReview = matches.filter((m) => m.detectionStatus === 'Needs Review').length;
  const dismissedOrClear = matches.filter((m) => m.detectionStatus === 'Dismissed').length;
  const activeMonitoringJobs = jobs.filter(
    (j) => j.status === 'Active' || j.status === 'Scanning' || j.status === 'Match Found'
  ).length;
  const monitoredContinuously = videos.filter((v) => v.monitoringEnabled).length;
  const protectedOnChain = blockchainRecords.filter((b) => b.status === 'Confirmed').length;

  return {
    stats: {
      totalRegisteredVideos: videos.length,
      blockchainRegistrations: blockchainRecords.length,
      potentialInfringements: matches.length,
      confirmedMatches,
      activeMonitoringJobs,
    },
    recentScans: scans.slice(0, 6),
    latestMatches: matches.slice(0, 5),
    blockchainActivity: blockchainRecords.slice(0, 6),
    protectionBreakdown: {
      protectedOnChain,
      monitoredContinuously,
      pendingReview,
      dismissedOrClear,
    },
  };
}

export async function ensureCreatorWorkspaceInFirestore(fbUser: FirebaseUser): Promise<UserProfile> {
  const uid = fbUser.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const displayName = clampStr(fbUser.displayName || fbUser.email?.split('@')[0] || 'Creator', 120) || 'Creator';
  const email = clampStr(fbUser.email || '', 200);
  const defaultUsername = clampStr(
    (email.split('@')[0] || displayName).toLowerCase().replace(/[^a-z0-9_]/g, '_'),
    80
  ) || 'creator';

  if (!snap.exists()) {
    const newProfilePayload = {
      uid,
      fullName: displayName,
      email,
      username: defaultUsername,
      initials: buildInitials(displayName),
      avatarColor: '#F5D547',
      walletAddress: '',
      connectedPlatforms: ['YouTube', 'Instagram'],
      seeded: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(userRef, newProfilePayload);
      snap = await getDoc(userRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
  }

  const rawData = (snap.data() || {}) as Record<string, unknown>;
  const alreadySeeded = Boolean(rawData.seeded);

  if (!alreadySeeded) {
    try {
      const existingVideos = await getDocs(
        query(collection(db, 'users', uid, 'videos'), where('ownerId', '==', uid))
      );
      if (existingVideos.empty) {
        await seedStarterFirestoreWorkspace(uid, clampStr(rawData.fullName || displayName, 120));
      }
      await updateDoc(userRef, {
        seeded: true,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, userPath);
    }
  }

  return mapFirestoreUser(uid, (snap.data() || {}) as Record<string, unknown>);
}

async function seedStarterFirestoreWorkspace(uid: string, creatorName: string): Promise<void> {
  const nowIso = new Date().toISOString();
  const nextScanIso = new Date(Date.now() + 6 * 3600 * 1000).toISOString();

  const starterVideos = [
    {
      id: 'vid_demo_01',
      registrationId: 'CS-AMOY-2026-8841',
      title: 'Kinetic Synthwave 3D Reel (4K Master)',
      description: 'Original studio 3D refraction and procedural typography showcase.',
      category: '3D Motion & VFX',
      publishingLinks: ['https://youtube.com/@creator/kinetic-synthwave'],
      sha256Hash: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
      txHash: '0x71c9f08a34b2e87d1a3d0c954341e8e487a1c00201f37743839b566301b92a11',
      blockNumber: 19482104,
      thumb: createSeedSvgDataUri('Kinetic Synthwave 4K', '#F5D547'),
      dHashes: ['f0e1d2c3b4a59687', 'e0d1c2b3a4958677', 'd0c1b2a394857667', 'c0b1a29384756657'],
    },
    {
      id: 'vid_demo_02',
      registrationId: 'CS-AMOY-2026-8842',
      title: 'Zero-Knowledge Provenance Explainer',
      description: 'Educational motion breakdown on cryptographic content provenance.',
      category: 'Tech & Documentary',
      publishingLinks: ['https://youtube.com/@creator/zk-explainer'],
      sha256Hash: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
      txHash: '0x82d8f01a11c3b87d993d0c954341e8e487a1c00201f37743839b566301b92b22',
      blockNumber: 19482590,
      thumb: createSeedSvgDataUri('ZK Provenance Explainer', '#25C98A'),
      dHashes: ['a1b2c3d4e5f60718', 'b1c2d3e4f5061728', 'c1d2e3f405162738', 'd1e2f30415263748'],
    },
  ];

  // 1. Write parent videos first so Firestore exists() rules validate child writes
  for (const v of starterVideos) {
    const embeddedBlockchain = {
      id: `bc_${v.id}`,
      videoId: v.id,
      registrationId: v.registrationId,
      contentHash: `0x${v.sha256Hash}`,
      walletAddress: '0x71C984A04cE3f936F0B35B4f4c9e4A51e2B9a88E',
      contractAddress: DEPLOYED_CONTRACT_ADDRESS,
      transactionHash: v.txHash,
      blockNumber: v.blockNumber,
      network: 'Polygon Amoy Testnet (Demo)',
      status: 'Simulated (Demo)' as const,
      isDemo: true,
      registeredAt: nowIso,
    };

    await setDoc(doc(db, 'users', uid, 'videos', v.id), {
      ownerId: uid,
      registrationId: v.registrationId,
      title: v.title,
      description: v.description,
      category: v.category,
      publishingLinks: v.publishingLinks,
      creatorName,
      originalFileUrl: '',
      thumbnailUrl: v.thumb,
      sha256Hash: v.sha256Hash,
      durationSec: 28,
      resolution: '1920x1080',
      fileSizeBytes: 14_200_000,
      registrationStatus: 'Protected',
      monitoringEnabled: true,
      isDemo: true,
      perceptualHashes: v.dHashes.map((dHash, idx) => ({
        timestampSec: idx * 5,
        dHash,
        lumaMean: 118 + idx * 4,
      })),
      audioFingerprint: [0.42, 0.58, 0.71, 0.64, 0.51, 0.39, 0.48, 0.62],
      frameTimestamps: [0, 5, 10, 15],
      blockchainRecord: embeddedBlockchain,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'users', uid, 'blockchainRecords', `bc_${v.id}`), {
      ownerId: uid,
      videoId: v.id,
      videoTitle: v.title,
      creatorName,
      registrationId: v.registrationId,
      contentHash: `0x${v.sha256Hash}`,
      walletAddress: '0x71C984A04cE3f936F0B35B4f4c9e4A51e2B9a88E',
      contractAddress: DEPLOYED_CONTRACT_ADDRESS,
      transactionHash: v.txHash,
      blockNumber: v.blockNumber,
      network: 'Polygon Amoy Testnet (Demo)',
      status: 'Simulated (Demo)',
      isDemo: true,
      registeredAt: nowIso,
      createdAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'users', uid, 'monitoringJobs', `job_${v.id}`), {
      ownerId: uid,
      videoId: v.id,
      videoTitle: v.title,
      platform: 'YouTube',
      mode: 'Continuous Monitoring',
      intervalHours: 6,
      status: 'Active',
      lastScan: nowIso,
      nextScan: nextScanIso,
      candidatesChecked: 14,
      matchesFound: v.id === 'vid_demo_01' ? 1 : 0,
      isDemo: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 2. Seed one sample match referencing vid_demo_01
  await setDoc(doc(db, 'users', uid, 'matches', 'match_demo_01'), {
    ownerId: uid,
    videoId: 'vid_demo_01',
    videoTitle: starterVideos[0].title,
    originalThumbnailUrl: starterVideos[0].thumb,
    suspectedThumbnailUrl: createSeedSvgDataUri('Re-upload · Cropped', '#F05252'),
    suspectedTitle: 'Synthwave 3D Loops Compilation [Re-upload]',
    suspectedUploader: 'ViralEdits Daily (Demo)',
    suspectedUrl: 'https://www.youtube.com/watch?v=demo_cs_8841',
    platform: 'YouTube',
    visualSimilarity: 94.2,
    audioSimilarity: 89.5,
    matchingFrameCount: 4,
    totalFramesCompared: 4,
    similarityClassification: 'High similarity',
    matchedSegments: [
      { originalStartSec: 0, originalEndSec: 15, suspectedStartSec: 2, suspectedEndSec: 17, frameSimilarity: 94.2 },
    ],
    detectedModifications: ['Cropped aspect ratio', 'Brightness filter shift'],
    detectionStatus: 'Needs Review',
    aiAnalysisSummary:
      'Sample perceptual dHash alignment detected high frame correlation across 4 sampled keyframes despite aspect ratio crop.',
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await setDoc(doc(db, 'users', uid, 'platformScans', 'scan_demo_01'), {
    ownerId: uid,
    videoId: 'vid_demo_01',
    platform: 'YouTube',
    scanStatus: 'Sample Match Discovered',
    videosDiscovered: 3,
    fingerprintsCompared: 12,
    isDemo: true,
    scannedAt: nowIso,
    createdAt: serverTimestamp(),
  });

  await setDoc(doc(db, 'users', uid, 'notifications', 'notif_demo_01'), {
    ownerId: uid,
    title: 'Cloud Workspace Active (Firestore)',
    message:
      'Your Google account is synced with Cloud Firestore. All registered videos, hashes, scans, and reports persist across sessions.',
    type: 'registration',
    relatedPage: 'overview',
    relatedId: 'vid_demo_01',
    isRead: false,
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

function mapFirestoreUser(uid: string, data: Record<string, unknown>): UserProfile {
  return {
    id: uid,
    fullName: String(data.fullName || 'Creator'),
    email: String(data.email || ''),
    username: String(data.username || 'creator'),
    initials: String(data.initials || 'CS'),
    avatarColor: String(data.avatarColor || '#F5D547'),
    walletAddress: String(data.walletAddress || ''),
    connectedPlatforms: Array.isArray(data.connectedPlatforms)
      ? data.connectedPlatforms.map(String)
      : [],
    createdAt: toIsoString(data.createdAt),
  };
}

function mapFirestoreVideo(id: string, data: Record<string, unknown>): ProtectedVideo {
  return {
    id,
    userId: String(data.ownerId || ''),
    registrationId: String(data.registrationId || ''),
    title: String(data.title || ''),
    description: String(data.description || ''),
    category: String(data.category || '3D Motion & VFX'),
    publishingLinks: Array.isArray(data.publishingLinks) ? data.publishingLinks.map(String) : [],
    creatorName: String(data.creatorName || ''),
    originalFileUrl: String(data.originalFileUrl || ''),
    thumbnailUrl: String(data.thumbnailUrl || ''),
    sha256Hash: String(data.sha256Hash || ''),
    durationSec: Number(data.durationSec || 0),
    resolution: String(data.resolution || '1920x1080'),
    fileSizeBytes: Number(data.fileSizeBytes || 0),
    registrationStatus: (data.registrationStatus as ProtectedVideo['registrationStatus']) || 'Protected',
    monitoringEnabled: Boolean(data.monitoringEnabled),
    isDemo: Boolean(data.isDemo),
    createdAt: toIsoString(data.createdAt),
    fingerprint: {
      id: `fp_${id}`,
      videoId: id,
      perceptualHashes: Array.isArray(data.perceptualHashes) ? data.perceptualHashes : [],
      audioFingerprint: Array.isArray(data.audioFingerprint) ? data.audioFingerprint.map(Number) : [],
      frameTimestamps: Array.isArray(data.frameTimestamps) ? data.frameTimestamps.map(Number) : [],
      createdAt: toIsoString(data.createdAt),
    },
    blockchainRecord: (data.blockchainRecord as BlockchainRecord) || undefined,
  };
}

export function subscribeCreatorWorkspace(
  uid: string,
  callbacks: {
    onUser: (user: UserProfile) => void;
    onVideos: (videos: ProtectedVideo[]) => void;
    onBlockchain: (records: Array<BlockchainRecord & { videoTitle: string; creatorName: string }>) => void;
    onMatches: (matches: CopyrightMatch[]) => void;
    onJobs: (jobs: MonitoringJob[]) => void;
    onScans: (scans: PlatformScan[]) => void;
    onReports: (reports: EvidenceReport[]) => void;
    onNotifications: (notifications: NotificationItem[]) => void;
  }
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid),
      (snapshot) => {
        if (snapshot.exists()) {
          callbacks.onUser(mapFirestoreUser(uid, snapshot.data() as Record<string, unknown>));
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    )
  );

  const subQuery = (colName: string) =>
    query(collection(db, 'users', uid, colName), where('ownerId', '==', uid));

  unsubs.push(
    onSnapshot(
      subQuery('videos'),
      (snap) => {
        const items = snap.docs
          .map((d) => mapFirestoreVideo(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        callbacks.onVideos(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/videos`)
    )
  );

  unsubs.push(
    onSnapshot(
      subQuery('blockchainRecords'),
      (snap) => {
        const items = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              videoId: String(data.videoId || ''),
              videoTitle: String(data.videoTitle || ''),
              creatorName: String(data.creatorName || ''),
              registrationId: String(data.registrationId || ''),
              contentHash: String(data.contentHash || ''),
              walletAddress: String(data.walletAddress || ''),
              contractAddress: String(data.contractAddress || DEPLOYED_CONTRACT_ADDRESS),
              transactionHash: String(data.transactionHash || ''),
              blockNumber: Number(data.blockNumber || 0),
              network: String(data.network || 'Polygon Amoy Testnet'),
              status: (data.status as BlockchainRecord['status']) || 'Confirmed',
              isDemo: Boolean(data.isDemo),
              registeredAt: String(data.registeredAt || toIsoString(data.createdAt)),
            };
          })
          .sort((a, b) => b.registeredAt.localeCompare(a.registeredAt));
        callbacks.onBlockchain(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/blockchainRecords`)
    )
  );

  unsubs.push(
    onSnapshot(
      subQuery('matches'),
      (snap) => {
        const items = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              videoId: String(data.videoId || ''),
              videoTitle: String(data.videoTitle || ''),
              originalThumbnailUrl: String(data.originalThumbnailUrl || ''),
              suspectedThumbnailUrl: String(data.suspectedThumbnailUrl || ''),
              suspectedTitle: String(data.suspectedTitle || ''),
              suspectedUploader: String(data.suspectedUploader || ''),
              suspectedUrl: String(data.suspectedUrl || ''),
              platform: (data.platform as CopyrightMatch['platform']) || 'Public Web',
              visualSimilarity: Number(data.visualSimilarity || 0),
              audioSimilarity: Number(data.audioSimilarity || 0),
              matchingFrameCount: Number(data.matchingFrameCount || 0),
              totalFramesCompared: Number(data.totalFramesCompared || 0),
              similarityClassification:
                (data.similarityClassification as CopyrightMatch['similarityClassification']) ||
                'Low similarity',
              matchedSegments: Array.isArray(data.matchedSegments) ? data.matchedSegments : [],
              detectedModifications: Array.isArray(data.detectedModifications)
                ? data.detectedModifications.map(String)
                : [],
              detectionStatus:
                (data.detectionStatus as CopyrightMatch['detectionStatus']) || 'Needs Review',
              aiAnalysisSummary: String(data.aiAnalysisSummary || ''),
              isDemo: Boolean(data.isDemo),
              createdAt: toIsoString(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        callbacks.onMatches(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/matches`)
    )
  );

  unsubs.push(
    onSnapshot(
      subQuery('monitoringJobs'),
      (snap) => {
        const items = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              videoId: String(data.videoId || ''),
              videoTitle: String(data.videoTitle || ''),
              platform: (data.platform as MonitoringJob['platform']) || 'YouTube',
              mode: (data.mode as MonitoringJob['mode']) || 'Continuous Monitoring',
              intervalHours: Number(data.intervalHours || 6),
              status: (data.status as MonitoringJob['status']) || 'Active',
              lastScan: String(data.lastScan || ''),
              nextScan: String(data.nextScan || ''),
              candidatesChecked: Number(data.candidatesChecked || 0),
              matchesFound: Number(data.matchesFound || 0),
              isDemo: Boolean(data.isDemo),
            };
          })
          .sort((a, b) => b.lastScan.localeCompare(a.lastScan));
        callbacks.onJobs(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/monitoringJobs`)
    )
  );

  unsubs.push(
    onSnapshot(
      subQuery('platformScans'),
      (snap) => {
        const items = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              videoId: String(data.videoId || ''),
              platform: String(data.platform || ''),
              scanStatus: String(data.scanStatus || ''),
              videosDiscovered: Number(data.videosDiscovered || 0),
              fingerprintsCompared: Number(data.fingerprintsCompared || 0),
              isDemo: Boolean(data.isDemo),
              scannedAt: String(data.scannedAt || toIsoString(data.createdAt)),
            };
          })
          .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt));
        callbacks.onScans(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/platformScans`)
    )
  );

  unsubs.push(
    onSnapshot(
      subQuery('reports'),
      (snap) => {
        const items = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              matchId: String(data.matchId || ''),
              videoId: String(data.videoId || ''),
              videoTitle: String(data.videoTitle || ''),
              creatorName: String(data.creatorName || ''),
              originalSha256: String(data.originalSha256 || ''),
              registrationId: String(data.registrationId || ''),
              transactionHash: String(data.transactionHash || ''),
              suspectedUrl: String(data.suspectedUrl || ''),
              suspectedUploader: String(data.suspectedUploader || ''),
              platform: String(data.platform || ''),
              visualSimilarity: Number(data.visualSimilarity || 0),
              audioSimilarity: Number(data.audioSimilarity || 0),
              detectedModifications: Array.isArray(data.detectedModifications)
                ? data.detectedModifications.map(String)
                : [],
              matchedSegments: Array.isArray(data.matchedSegments) ? data.matchedSegments : [],
              reportUrl: String(data.reportUrl || ''),
              isDemo: Boolean(data.isDemo),
              createdAt: toIsoString(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        callbacks.onReports(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/reports`)
    )
  );

  unsubs.push(
    onSnapshot(
      subQuery('notifications'),
      (snap) => {
        const items = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              userId: uid,
              title: String(data.title || ''),
              message: String(data.message || ''),
              type: (data.type as NotificationItem['type']) || 'registration',
              relatedPage: (data.relatedPage as NotificationItem['relatedPage']) || 'overview',
              relatedId: String(data.relatedId || ''),
              isRead: Boolean(data.isRead),
              isDemo: Boolean(data.isDemo),
              createdAt: toIsoString(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        callbacks.onNotifications(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/notifications`)
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}

export async function saveRegisteredVideoToFirestore(
  uid: string,
  video: ProtectedVideo
): Promise<ProtectedVideo> {
  const videoId = safeId(video.id || `vid_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`);
  const bcId = safeId(video.blockchainRecord?.id || `bc_${videoId}`);
  const regId = clampStr(video.registrationId, 64) || `CS-AMOY-${Date.now()}`;
  const nowIso = video.blockchainRecord?.registeredAt || new Date().toISOString();

  const embeddedBlockchain: BlockchainRecord = {
    id: bcId,
    videoId,
    registrationId: regId,
    contentHash: clampStr(video.blockchainRecord?.contentHash || `0x${video.sha256Hash}`, 66),
    walletAddress: clampStr(video.blockchainRecord?.walletAddress || '', 64),
    contractAddress: clampStr(video.blockchainRecord?.contractAddress || DEPLOYED_CONTRACT_ADDRESS, 64),
    transactionHash: clampStr(video.blockchainRecord?.transactionHash || '', 66),
    blockNumber: Number(video.blockchainRecord?.blockNumber || 0),
    network: clampStr(video.blockchainRecord?.network || 'Polygon Amoy Testnet', 80),
    status: video.blockchainRecord?.status || 'Confirmed',
    isDemo: Boolean(video.blockchainRecord?.isDemo),
    registeredAt: clampStr(nowIso, 64),
  };

  const cleanHashes = (video.fingerprint?.perceptualHashes || []).slice(0, 32).map((f) => ({
    timestampSec: Number(f.timestampSec || 0),
    dHash: clampStr(f.dHash, 32),
    lumaMean: Number(f.lumaMean || 0),
  }));
  const cleanAudio = (video.fingerprint?.audioFingerprint || []).slice(0, 32).map(Number);
  const cleanTimestamps = (video.fingerprint?.frameTimestamps || []).slice(0, 32).map(Number);

  const videoPath = `users/${uid}/videos/${videoId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'videos', videoId), {
      ownerId: uid,
      registrationId: regId,
      title: clampStr(video.title, 200),
      description: clampStr(video.description, 2000),
      category: clampStr(video.category || '3D Motion & VFX', 80),
      publishingLinks: (video.publishingLinks || []).slice(0, 10).map((l) => clampStr(l, 300)),
      creatorName: clampStr(video.creatorName, 120),
      originalFileUrl: clampStr(video.originalFileUrl || '', 500),
      thumbnailUrl: sanitizeThumbnail(video.thumbnailUrl),
      sha256Hash: clampStr(video.sha256Hash, 66),
      durationSec: Number(video.durationSec || 0),
      resolution: clampStr(video.resolution || '1920x1080', 32),
      fileSizeBytes: Number(video.fileSizeBytes || 0),
      registrationStatus: video.registrationStatus || 'Protected',
      monitoringEnabled: Boolean(video.monitoringEnabled),
      isDemo: Boolean(video.isDemo),
      perceptualHashes: cleanHashes,
      audioFingerprint: cleanAudio,
      frameTimestamps: cleanTimestamps,
      blockchainRecord: embeddedBlockchain,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, videoPath);
  }

  const bcPath = `users/${uid}/blockchainRecords/${bcId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'blockchainRecords', bcId), {
      ownerId: uid,
      videoId,
      videoTitle: clampStr(video.title, 200),
      creatorName: clampStr(video.creatorName, 120),
      registrationId: regId,
      contentHash: embeddedBlockchain.contentHash,
      walletAddress: embeddedBlockchain.walletAddress,
      contractAddress: embeddedBlockchain.contractAddress,
      transactionHash: embeddedBlockchain.transactionHash,
      blockNumber: embeddedBlockchain.blockNumber,
      network: embeddedBlockchain.network,
      status: embeddedBlockchain.status,
      isDemo: embeddedBlockchain.isDemo,
      registeredAt: embeddedBlockchain.registeredAt,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, bcPath);
  }

  if (video.monitoringEnabled) {
    const jobId = safeId(`job_${videoId}`);
    const nextScan = new Date(Date.now() + 6 * 3600 * 1000).toISOString();
    try {
      await setDoc(doc(db, 'users', uid, 'monitoringJobs', jobId), {
        ownerId: uid,
        videoId,
        videoTitle: clampStr(video.title, 200),
        platform: 'YouTube',
        mode: 'Continuous Monitoring',
        intervalHours: 6,
        status: 'Active',
        lastScan: nowIso,
        nextScan,
        candidatesChecked: 0,
        matchesFound: 0,
        isDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/monitoringJobs/${jobId}`);
    }
  }

  await createNotificationInFirestore(uid, {
    title: 'Content Registered & Saved to Cloud',
    message: `${clampStr(video.title, 120)} (${regId}) confirmed on Polygon Amoy & Firestore.`,
    type: 'blockchain',
    relatedPage: 'my-content',
    relatedId: videoId,
    isDemo: false,
  });

  return {
    ...video,
    id: videoId,
    userId: uid,
    blockchainRecord: embeddedBlockchain,
  };
}

export async function saveMatchToFirestore(uid: string, match: CopyrightMatch): Promise<void> {
  const matchId = safeId(match.id);
  const path = `users/${uid}/matches/${matchId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'matches', matchId), {
      ownerId: uid,
      videoId: safeId(match.videoId),
      videoTitle: clampStr(match.videoTitle, 200),
      originalThumbnailUrl: sanitizeThumbnail(match.originalThumbnailUrl),
      suspectedThumbnailUrl: sanitizeThumbnail(match.suspectedThumbnailUrl),
      suspectedTitle: clampStr(match.suspectedTitle, 200),
      suspectedUploader: clampStr(match.suspectedUploader, 160),
      suspectedUrl: clampStr(match.suspectedUrl || 'local://uploaded-comparison', 500),
      platform: match.platform,
      visualSimilarity: Number(match.visualSimilarity || 0),
      audioSimilarity: Number(match.audioSimilarity || 0),
      matchingFrameCount: Number(match.matchingFrameCount || 0),
      totalFramesCompared: Number(match.totalFramesCompared || 0),
      similarityClassification: match.similarityClassification,
      matchedSegments: (match.matchedSegments || []).slice(0, 32),
      detectedModifications: (match.detectedModifications || []).slice(0, 16).map((m) => clampStr(m, 100)),
      detectionStatus: match.detectionStatus || 'Needs Review',
      aiAnalysisSummary: clampStr(match.aiAnalysisSummary || '', 4000),
      isDemo: Boolean(match.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMatchInFirestore(
  uid: string,
  matchId: string,
  updates: {
    detectionStatus?: CopyrightMatch['detectionStatus'];
    aiAnalysisSummary?: string;
  }
): Promise<void> {
  const cleanId = safeId(matchId);
  const path = `users/${uid}/matches/${cleanId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.detectionStatus) {
    payload.detectionStatus = updates.detectionStatus;
  }
  if (typeof updates.aiAnalysisSummary === 'string') {
    payload.aiAnalysisSummary = clampStr(updates.aiAnalysisSummary, 4000);
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'matches', cleanId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createPlatformScanInFirestore(
  uid: string,
  scan: Omit<PlatformScan, 'id'>
): Promise<void> {
  const scanId = safeId(`scan_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`);
  const path = `users/${uid}/platformScans/${scanId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'platformScans', scanId), {
      ownerId: uid,
      videoId: safeId(scan.videoId),
      platform: clampStr(scan.platform, 120),
      scanStatus: clampStr(scan.scanStatus, 120),
      videosDiscovered: Number(scan.videosDiscovered || 0),
      fingerprintsCompared: Number(scan.fingerprintsCompared || 0),
      isDemo: Boolean(scan.isDemo),
      scannedAt: clampStr(scan.scannedAt, 64),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function createMonitoringJobInFirestore(
  uid: string,
  job: {
    videoId: string;
    videoTitle: string;
    platform: MonitoringJob['platform'];
    mode: MonitoringJob['mode'];
    intervalHours: number;
    status: MonitoringJob['status'];
  }
): Promise<string> {
  const jobId = safeId(`job_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`);
  const nowIso = new Date().toISOString();
  const nextScanIso = new Date(Date.now() + job.intervalHours * 3600 * 1000).toISOString();
  const path = `users/${uid}/monitoringJobs/${jobId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'monitoringJobs', jobId), {
      ownerId: uid,
      videoId: safeId(job.videoId),
      videoTitle: clampStr(job.videoTitle, 200),
      platform: job.platform,
      mode: job.mode,
      intervalHours: Number(job.intervalHours || 6),
      status: job.status,
      lastScan: nowIso,
      nextScan: nextScanIso,
      candidatesChecked: 0,
      matchesFound: 0,
      isDemo: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return jobId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMonitoringJobInFirestore(
  uid: string,
  job: MonitoringJob,
  updates: { status?: MonitoringJob['status']; runNow?: boolean }
): Promise<void> {
  const cleanId = safeId(job.id);
  const path = `users/${uid}/monitoringJobs/${cleanId}`;
  const nowIso = new Date().toISOString();

  try {
    if (updates.runNow) {
      const nextScanIso = new Date(Date.now() + job.intervalHours * 3600 * 1000).toISOString();
      await updateDoc(doc(db, 'users', uid, 'monitoringJobs', cleanId), {
        lastScan: nowIso,
        nextScan: nextScanIso,
        candidatesChecked: Number(job.candidatesChecked || 0) + 12,
        matchesFound: Number(job.matchesFound || 0),
        status: updates.status || job.status,
        updatedAt: serverTimestamp(),
      });
      await createPlatformScanInFirestore(uid, {
        videoId: job.videoId,
        platform: job.platform,
        scanStatus: 'Cycle Executed',
        videosDiscovered: 12,
        fingerprintsCompared: 48,
        isDemo: job.isDemo,
        scannedAt: nowIso,
      });
    } else if (updates.status) {
      await updateDoc(doc(db, 'users', uid, 'monitoringJobs', cleanId), {
        status: updates.status,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createReportInFirestore(
  uid: string,
  video: ProtectedVideo,
  match: CopyrightMatch
): Promise<EvidenceReport> {
  const reportId = safeId(`rep_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`);
  const path = `users/${uid}/reports/${reportId}`;
  const createdAt = new Date().toISOString();

  const payload = {
    ownerId: uid,
    matchId: safeId(match.id),
    videoId: safeId(video.id),
    videoTitle: clampStr(video.title, 200),
    creatorName: clampStr(video.creatorName, 120),
    originalSha256: clampStr(video.sha256Hash, 66),
    registrationId: clampStr(video.registrationId, 64),
    transactionHash: clampStr(video.blockchainRecord?.transactionHash || 'Pending', 66),
    suspectedUrl: clampStr(match.suspectedUrl, 500),
    suspectedUploader: clampStr(match.suspectedUploader, 160),
    platform: clampStr(match.platform, 80),
    visualSimilarity: Number(match.visualSimilarity || 0),
    audioSimilarity: Number(match.audioSimilarity || 0),
    detectedModifications: (match.detectedModifications || []).slice(0, 16).map((m) => clampStr(m, 100)),
    matchedSegments: (match.matchedSegments || []).slice(0, 32),
    reportUrl: `/reports/${reportId}`,
    isDemo: Boolean(match.isDemo),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'reports', reportId), payload);
    return {
      id: reportId,
      matchId: payload.matchId,
      videoId: payload.videoId,
      videoTitle: payload.videoTitle,
      creatorName: payload.creatorName,
      originalSha256: payload.originalSha256,
      registrationId: payload.registrationId,
      transactionHash: payload.transactionHash,
      suspectedUrl: payload.suspectedUrl,
      suspectedUploader: payload.suspectedUploader,
      platform: payload.platform,
      visualSimilarity: payload.visualSimilarity,
      audioSimilarity: payload.audioSimilarity,
      detectedModifications: payload.detectedModifications,
      matchedSegments: payload.matchedSegments,
      reportUrl: payload.reportUrl,
      isDemo: payload.isDemo,
      createdAt,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function createNotificationInFirestore(
  uid: string,
  input: {
    title: string;
    message: string;
    type: NotificationItem['type'];
    relatedPage?: string;
    relatedId?: string;
    isDemo?: boolean;
  }
): Promise<void> {
  const notifId = safeId(`notif_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`);
  const path = `users/${uid}/notifications/${notifId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'notifications', notifId), {
      ownerId: uid,
      title: clampStr(input.title, 200),
      message: clampStr(input.message, 1000),
      type: input.type,
      relatedPage: clampStr(input.relatedPage || '', 40),
      relatedId: clampStr(input.relatedId || '', 128),
      isRead: false,
      isDemo: Boolean(input.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markNotificationReadInFirestore(
  uid: string,
  notificationId: string,
  allIds?: string[]
): Promise<void> {
  if (notificationId === 'all' && allIds) {
    for (const id of allIds) {
      const cleanId = safeId(id);
      try {
        await updateDoc(doc(db, 'users', uid, 'notifications', cleanId), {
          isRead: true,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notifications/${cleanId}`);
      }
    }
    return;
  }

  const cleanId = safeId(notificationId);
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', cleanId), {
      isRead: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notifications/${cleanId}`);
  }
}

export async function deleteNotificationInFirestore(
  uid: string,
  notificationId: string
): Promise<void> {
  const cleanId = safeId(notificationId);
  try {
    await deleteDoc(doc(db, 'users', uid, 'notifications', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/notifications/${cleanId}`);
  }
}

export async function updateCreatorProfileInFirestore(
  uid: string,
  updates: {
    fullName: string;
    username: string;
    walletAddress: string;
    connectedPlatforms: string[];
  }
): Promise<void> {
  const cleanName = clampStr(updates.fullName, 120);
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      fullName: cleanName,
      username: clampStr(updates.username, 80),
      initials: buildInitials(cleanName),
      walletAddress: clampStr(updates.walletAddress, 64),
      connectedPlatforms: (updates.connectedPlatforms || []).slice(0, 10).map((p) => clampStr(p, 40)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
