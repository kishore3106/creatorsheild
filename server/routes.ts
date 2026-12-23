import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import {
  issueBearerToken,
  mapUserRow,
  requireAuth,
  type AuthenticatedRequest,
} from './auth';
import { db, hashPassword, verifyPassword } from './db';
import {
  analyzeMatchWithGemini,
  animateImageToVideoWithGemini,
  generateOrEditImageWithGemini,
  searchCopyrightGroundingWithGemini,
  searchPlatformPolicyWithGemini,
} from './services/geminiService';
import { searchYouTubeCandidates } from './services/youtubeService';
import { ethers } from 'ethers';
import {
  analyzeFrameSequenceMatch,
  classifySimilarity,
  computeAudioSimilarity,
} from '../src/utils/fingerprinting';
import {
  DEPLOYED_CONTRACT_ADDRESS,
  isValidTransactionHash,
} from '../src/utils/blockchainHelpers';
import { formatApiErrorMessage } from '../src/utils/grounding';
import type { FrameFingerprint } from '../src/types/creatorshield';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set(['.mp4', '.mov', '.webm', '.mkv']);
const ALLOWED_MIME = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-matroska',
  'application/octet-stream',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.webm';
    cb(null, `cs_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB limit
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) && !ALLOWED_MIME.has(file.mimetype)) {
      cb(new Error('Unsupported video format. Upload MP4, MOV, or WebM.'));
      return;
    }
    cb(null, true);
  },
});

// Simple in-memory rate limiter per IP
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxReq: number, windowMs: number) {
  return (req: Request, res: Response, next: express.NextFunction) => {
    const ip = req.ip || 'local';
    const now = Date.now();
    const entry = rateBuckets.get(ip);
    if (!entry || now > entry.resetAt) {
      rateBuckets.set(ip, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (entry.count >= maxReq) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    entry.count += 1;
    next();
  };
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function mapVideoRow(row: Record<string, unknown>) {
  const fp = db
    .prepare('SELECT * FROM fingerprints WHERE video_id = ?')
    .get(String(row.id)) as Record<string, unknown> | undefined;
  const bc = db
    .prepare('SELECT * FROM blockchain_records WHERE video_id = ? ORDER BY registered_at DESC LIMIT 1')
    .get(String(row.id)) as Record<string, unknown> | undefined;

  return {
    id: String(row.id),
    userId: String(row.user_id),
    registrationId: String(row.registration_id),
    title: String(row.title),
    description: String(row.description),
    category: String(row.category),
    publishingLinks: JSON.parse(String(row.publishing_links || '[]')),
    creatorName: String(row.creator_name),
    originalFileUrl: String(row.original_file_url),
    thumbnailUrl: String(row.thumbnail_url),
    sha256Hash: String(row.sha256_hash),
    durationSec: Number(row.duration_sec),
    resolution: String(row.resolution),
    fileSizeBytes: Number(row.file_size_bytes),
    registrationStatus: String(row.registration_status),
    monitoringEnabled: Boolean(row.monitoring_enabled),
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
    fingerprint: fp
      ? {
          id: String(fp.id),
          videoId: String(fp.video_id),
          perceptualHashes: JSON.parse(String(fp.perceptual_hashes || '[]')),
          audioFingerprint: JSON.parse(String(fp.audio_fingerprint || '[]')),
          frameTimestamps: JSON.parse(String(fp.frame_timestamps || '[]')),
          createdAt: String(fp.created_at),
        }
      : undefined,
    blockchainRecord: bc
      ? {
          id: String(bc.id),
          videoId: String(bc.video_id),
          registrationId: String(bc.registration_id),
          contentHash: String(bc.content_hash),
          walletAddress: String(bc.wallet_address),
          contractAddress: String(bc.contract_address || ''),
          transactionHash: String(bc.transaction_hash),
          blockNumber: Number(bc.block_number),
          network: String(bc.network),
          status: String(bc.status),
          isDemo: Boolean(bc.is_demo),
          registeredAt: String(bc.registered_at),
        }
      : undefined,
  };
}

function mapMatchRow(row: Record<string, unknown>) {
  const video = db
    .prepare('SELECT title, thumbnail_url FROM videos WHERE id = ?')
    .get(String(row.video_id)) as { title?: string; thumbnail_url?: string } | undefined;
  return {
    id: String(row.id),
    videoId: String(row.video_id),
    videoTitle: video?.title ?? 'Protected Video',
    originalThumbnailUrl:
      video?.thumbnail_url ?? '/src/assets/images/thumb_kinetic_synth_1795749372653.jpg',
    suspectedThumbnailUrl: String(row.suspected_thumbnail_url),
    suspectedTitle: String(row.suspected_title),
    suspectedUploader: String(row.suspected_uploader),
    suspectedUrl: String(row.suspected_url),
    platform: String(row.platform),
    visualSimilarity: Number(row.visual_similarity),
    audioSimilarity: Number(row.audio_similarity),
    matchingFrameCount: Number(row.matching_frame_count),
    totalFramesCompared: Number(row.total_frames_compared),
    similarityClassification: String(row.similarity_classification),
    matchedSegments: JSON.parse(String(row.matched_segments || '[]')),
    detectedModifications: JSON.parse(String(row.detected_modifications || '[]')),
    detectionStatus: String(row.detection_status),
    aiAnalysisSummary: String(row.ai_analysis_summary || ''),
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
  };
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // Serve safely confined uploaded videos
  router.get('/uploads/:filename', (req: Request, res: Response) => {
    const filename = path.basename(req.params.filename || '');
    const resolved = path.resolve(UPLOAD_DIR, filename);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    res.sendFile(resolved);
  });

  // Integration readiness status (non-secret flags only)
  router.get('/integrations/status', (_req: Request, res: Response) => {
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    const youtubeKey = process.env.YOUTUBE_API_KEY?.trim();
    res.json({
      youtubeConfigured: Boolean(youtubeKey),
      geminiConfigured: Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY'),
      metaConfigured: Boolean(process.env.META_ACCESS_TOKEN?.trim()),
      polygonRpcUrl: process.env.POLYGON_AMOY_RPC_URL || 'https://rpc-amoy.polygon.technology/',
      contractAddress: process.env.CREATORSHIELD_CONTRACT_ADDRESS || DEPLOYED_CONTRACT_ADDRESS,
      demoModeActive: !youtubeKey,
    });
  });

  // Authentication Routes
  router.post('/auth/demo', rateLimit(30, 60_000), (_req: Request, res: Response) => {
    const row = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get('usr_demo_creator_01') as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Demo workspace unavailable.' });
      return;
    }
    const user = mapUserRow(row);
    const token = issueBearerToken(user.id);
    res.json({ token, user });
  });

  router.post('/auth/register', rateLimit(20, 60_000), (req: Request, res: Response) => {
    const { fullName, email, username, password, walletAddress } = req.body ?? {};
    if (!fullName || !email || !username || !password) {
      res.status(400).json({ error: 'Full name, email, username, and password are required.' });
      return;
    }
    if (String(password).length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanUsername = String(username).trim().toLowerCase();
    const existing = db
      .prepare('SELECT id FROM users WHERE email = ? OR username = ?')
      .get(cleanEmail, cleanUsername);

    if (existing) {
      res.status(409).json({ error: 'An account with this email or username already exists.' });
      return;
    }

    const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
    const initials = String(fullName)
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('') || 'CS';
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO users (id, full_name, email, username, password_hash, initials, avatar_color, wallet_address, connected_platforms, created_at)
      VALUES (?, ?, ?, ?, ?, ?, '#F5D547', ?, '[]', ?)
    `).run(
      id,
      String(fullName).trim(),
      cleanEmail,
      cleanUsername,
      hashPassword(String(password)),
      initials,
      String(walletAddress || '').trim(),
      now
    );

    db.prepare(`
      INSERT INTO notifications (id, user_id, title, message, type, related_page, related_id, is_read, is_demo, created_at)
      VALUES (?, ?, ?, ?, 'registration', 'register', '', 0, 0, ?)
    `).run(
      `notif_${crypto.randomUUID().slice(0, 10)}`,
      id,
      'CreatorShield Vault Initialized',
      'Your creator workspace is ready. Register your first video to generate SHA-256 and perceptual fingerprints.',
      now
    );

    const user = mapUserRow(
      db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>
    );
    const token = issueBearerToken(id);
    res.status(201).json({ token, user });
  });

  router.post('/auth/login', rateLimit(20, 60_000), (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const row = db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(String(email).trim().toLowerCase()) as Record<string, unknown> | undefined;

    if (!row || !verifyPassword(String(password), String(row.password_hash))) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const user = mapUserRow(row);
    const token = issueBearerToken(user.id);
    res.json({ token, user });
  });

  router.post('/auth/forgot-password', rateLimit(10, 60_000), (req: Request, res: Response) => {
    const { email } = req.body ?? {};
    if (!email || !String(email).includes('@')) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    res.json({
      sent: true,
      message: `If an account exists for ${String(email).trim()}, password recovery instructions have been queued.`,
    });
  });

  // Public Blockchain Verification Lookup (Registration ID or SHA-256 Hash)
  router.get('/blockchain/verify', (req: Request, res: Response) => {
    const query = String(req.query.q || '').trim();
    if (!query) {
      res.status(400).json({ error: 'Provide a Registration ID or SHA-256 hash to verify.' });
      return;
    }

    const normalizedHash = query.startsWith('0x') ? query.toLowerCase() : `0x${query.toLowerCase()}`;
    const record = db
      .prepare(
        `SELECT br.*, v.title as video_title, v.creator_name, v.sha256_hash, v.duration_sec, v.resolution
         FROM blockchain_records br
         JOIN videos v ON v.id = br.video_id
         WHERE LOWER(br.registration_id) = LOWER(?)
            OR LOWER(br.content_hash) = ?
            OR LOWER(v.sha256_hash) = LOWER(?)
            OR LOWER(br.transaction_hash) = LOWER(?)
         LIMIT 1`
      )
      .get(query, normalizedHash, query.replace(/^0x/, ''), query) as
      | Record<string, unknown>
      | undefined;

    if (!record) {
      res.json({ verified: false, record: null });
      return;
    }

    res.json({
      verified: true,
      record: {
        id: String(record.id),
        videoId: String(record.video_id),
        videoTitle: String(record.video_title),
        creatorName: String(record.creator_name),
        registrationId: String(record.registration_id),
        contentHash: String(record.content_hash),
        sha256Hash: String(record.sha256_hash),
        walletAddress: String(record.wallet_address),
        contractAddress: String(record.contract_address || DEPLOYED_CONTRACT_ADDRESS),
        transactionHash: String(record.transaction_hash),
        blockNumber: Number(record.block_number),
        network: String(record.network),
        status: String(record.status),
        isDemo: Boolean(record.is_demo),
        registeredAt: String(record.registered_at),
      },
    });
  });

  // Protected Dashboard Summary
  router.get('/dashboard', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user!.id;
    const videoRows = db
      .prepare('SELECT * FROM videos WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as Array<Record<string, unknown>>;

    const videoIds = videoRows.map((v) => String(v.id));
    if (videoIds.length === 0) {
      res.json({
        stats: {
          totalRegisteredVideos: 0,
          blockchainRegistrations: 0,
          potentialInfringements: 0,
          confirmedMatches: 0,
          activeMonitoringJobs: 0,
        },
        recentScans: [],
        latestMatches: [],
        blockchainActivity: [],
        protectionBreakdown: {
          protectedOnChain: 0,
          monitoredContinuously: 0,
          pendingReview: 0,
          dismissedOrClear: 0,
        },
      });
      return;
    }

    const placeholders = videoIds.map(() => '?').join(',');
    const bcRows = db
      .prepare(
        `SELECT * FROM blockchain_records WHERE video_id IN (${placeholders}) ORDER BY registered_at DESC`
      )
      .all(...videoIds) as Array<Record<string, unknown>>;

    const matchRows = db
      .prepare(
        `SELECT * FROM copyright_matches WHERE video_id IN (${placeholders}) ORDER BY created_at DESC`
      )
      .all(...videoIds) as Array<Record<string, unknown>>;

    const jobRows = db
      .prepare(`SELECT * FROM monitoring_jobs WHERE video_id IN (${placeholders})`)
      .all(...videoIds) as Array<Record<string, unknown>>;

    const scanRows = db
      .prepare(
        `SELECT * FROM platform_scans WHERE video_id IN (${placeholders}) ORDER BY scanned_at DESC LIMIT 6`
      )
      .all(...videoIds) as Array<Record<string, unknown>>;

    res.json({
      stats: {
        totalRegisteredVideos: videoRows.length,
        blockchainRegistrations: bcRows.length,
        potentialInfringements: matchRows.filter((m) => m.detection_status !== 'Dismissed').length,
        confirmedMatches: matchRows.filter((m) => m.detection_status === 'Confirmed Match').length,
        activeMonitoringJobs: jobRows.filter(
          (j) => j.status === 'Active' || j.status === 'Match Found' || j.status === 'Scanning'
        ).length,
      },
      recentScans: scanRows.map((s) => ({
        id: String(s.id),
        videoId: String(s.video_id),
        platform: String(s.platform),
        scanStatus: String(s.scan_status),
        videosDiscovered: Number(s.videos_discovered),
        fingerprintsCompared: Number(s.fingerprints_compared),
        isDemo: Boolean(s.is_demo),
        scannedAt: String(s.scanned_at),
      })),
      latestMatches: matchRows.slice(0, 5).map(mapMatchRow),
      blockchainActivity: bcRows.slice(0, 5).map((bc) => ({
        id: String(bc.id),
        videoId: String(bc.video_id),
        registrationId: String(bc.registration_id),
        contentHash: String(bc.content_hash),
        walletAddress: String(bc.wallet_address),
        contractAddress: String(bc.contract_address || ''),
        transactionHash: String(bc.transaction_hash),
        blockNumber: Number(bc.block_number),
        network: String(bc.network),
        status: String(bc.status),
        isDemo: Boolean(bc.is_demo),
        registeredAt: String(bc.registered_at),
      })),
      protectionBreakdown: {
        protectedOnChain: bcRows.length,
        monitoredContinuously: jobRows.filter((j) => j.mode === 'Continuous Monitoring').length,
        pendingReview: matchRows.filter((m) => m.detection_status === 'Needs Review').length,
        dismissedOrClear: matchRows.filter((m) => m.detection_status === 'Dismissed').length,
      },
    });
  });

  // Profile Management
  router.get('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  router.put('/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { fullName, username, walletAddress, connectedPlatforms, avatarColor } = req.body ?? {};
    const userId = req.user!.id;

    db.prepare(`
      UPDATE users
      SET full_name = ?, username = ?, wallet_address = ?, connected_platforms = ?, avatar_color = ?
      WHERE id = ?
    `).run(
      String(fullName || req.user!.fullName).trim(),
      String(username || req.user!.username).trim(),
      String(walletAddress ?? req.user!.walletAddress).trim(),
      JSON.stringify(Array.isArray(connectedPlatforms) ? connectedPlatforms : req.user!.connectedPlatforms),
      String(avatarColor || req.user!.avatarColor),
      userId
    );

    const updated = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(userId) as Record<string, unknown>;
    res.json({ user: mapUserRow(updated) });
  });

  // Protected Videos CRUD + Registration Pipeline
  router.get('/videos', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare('SELECT * FROM videos WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json({ videos: rows.map(mapVideoRow) });
  });

  router.get('/videos/check-duplicate', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rawHash = String(req.query.hash || '').trim().replace(/^0x/i, '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(rawHash)) {
      res.status(400).json({ error: 'Invalid SHA-256 hash format.' });
      return;
    }

    const existing = db
      .prepare(
        `SELECT v.registration_id, v.title, br.transaction_hash, br.wallet_address, br.contract_address, br.registered_at
         FROM videos v
         LEFT JOIN blockchain_records br ON br.video_id = v.id
         WHERE LOWER(v.sha256_hash) = ? AND v.is_demo = 0
         LIMIT 1`
      )
      .get(rawHash) as Record<string, unknown> | undefined;

    if (!existing) {
      res.json({ duplicate: false, existingRecord: null });
      return;
    }

    res.json({
      duplicate: true,
      existingRecord: {
        registrationId: String(existing.registration_id),
        title: String(existing.title),
        transactionHash: String(existing.transaction_hash || ''),
        walletAddress: String(existing.wallet_address || ''),
        contractAddress: String(existing.contract_address || DEPLOYED_CONTRACT_ADDRESS),
        registeredAt: String(existing.registered_at || ''),
      },
    });
  });

  router.post(
    '/videos/register',
    requireAuth,
    upload.single('videoFile'),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const userId = req.user!.id;
        const {
          title,
          description,
          category,
          publishingLinks,
          creatorName,
          sha256Hash,
          durationSec,
          resolution,
          perceptualHashes,
          audioFingerprint,
          frameTimestamps,
          thumbnailDataUrl,
          walletAddress,
          contractAddress,
          transactionHash,
          blockNumber,
          onChainTimestamp,
          monitoringEnabled,
        } = req.body ?? {};

        const cleanupUploadedFile = () => {
          if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
          }
        };

        if (!title || !sha256Hash) {
          cleanupUploadedFile();
          res.status(400).json({ error: 'Video title and SHA-256 hash are required.' });
          return;
        }

        // Compute server-side SHA-256 if a physical file was uploaded to verify integrity
        let verifiedSha = String(sha256Hash).trim().replace(/^0x/i, '').toLowerCase();
        let fileUrl = '/src/assets/images/thumb_kinetic_synth_1795749372653.jpg';
        let fileSizeBytes = 0;

        if (req.file) {
          const fileBytes = fs.readFileSync(req.file.path);
          const serverSha = crypto.createHash('sha256').update(fileBytes).digest('hex');
          if (verifiedSha && verifiedSha !== serverSha) {
            cleanupUploadedFile();
            res.status(400).json({ error: 'Uploaded file SHA-256 does not match the on-chain content hash.' });
            return;
          }
          verifiedSha = serverSha;
          fileUrl = `/api/uploads/${req.file.filename}`;
          fileSizeBytes = req.file.size;
        }

        if (!/^[0-9a-f]{64}$/.test(verifiedSha)) {
          cleanupUploadedFile();
          res.status(400).json({ error: 'Invalid SHA-256 digest format.' });
          return;
        }

        const existingVideo = db
          .prepare('SELECT id, registration_id FROM videos WHERE LOWER(sha256_hash) = ? AND is_demo = 0 LIMIT 1')
          .get(verifiedSha) as { id: string; registration_id: string } | undefined;

        if (existingVideo) {
          cleanupUploadedFile();
          res.status(409).json({
            error: `Duplicate registration blocked: this SHA-256 hash is already registered (${existingVideo.registration_id}).`,
          });
          return;
        }

        const cleanTxHash = String(transactionHash || '').trim();
        if (!isValidTransactionHash(cleanTxHash)) {
          cleanupUploadedFile();
          res.status(400).json({
            error: 'A confirmed Polygon Amoy transaction hash is required. Simulated registrations are disabled.',
          });
          return;
        }

        const cleanWallet = String(walletAddress || '').trim();
        if (!ethers.isAddress(cleanWallet)) {
          cleanupUploadedFile();
          res.status(400).json({ error: 'A valid MetaMask wallet address is required.' });
          return;
        }

        const rawContract = String(contractAddress || process.env.CREATORSHIELD_CONTRACT_ADDRESS || DEPLOYED_CONTRACT_ADDRESS).trim();
        if (!ethers.isAddress(rawContract)) {
          cleanupUploadedFile();
          res.status(400).json({ error: 'Invalid smart contract address.' });
          return;
        }

        const finalWallet = ethers.getAddress(cleanWallet);
        const finalContractAddress = ethers.getAddress(rawContract);
        const finalBlock = Number(blockNumber);
        if (!Number.isFinite(finalBlock) || finalBlock <= 0) {
          cleanupUploadedFile();
          res.status(400).json({ error: 'A confirmed Polygon Amoy block number is required.' });
          return;
        }

        const duplicateTx = db
          .prepare('SELECT id FROM blockchain_records WHERE LOWER(transaction_hash) = LOWER(?) LIMIT 1')
          .get(cleanTxHash);
        if (duplicateTx) {
          cleanupUploadedFile();
          res.status(409).json({ error: 'This blockchain transaction hash has already been recorded.' });
          return;
        }

        const videoId = `vid_${crypto.randomUUID().slice(0, 10)}`;
        const regId = `CS-AMOY-2026-${Math.floor(1000 + Math.random() * 8999)}`;
        const now = new Date().toISOString();
        const confirmedTimestamp =
          typeof onChainTimestamp === 'string' && !Number.isNaN(Date.parse(onChainTimestamp))
            ? new Date(onChainTimestamp).toISOString()
            : now;

        const thumbUrl =
          typeof thumbnailDataUrl === 'string' && thumbnailDataUrl.startsWith('data:image/')
            ? thumbnailDataUrl
            : '/src/assets/images/thumb_optics_prism_1795749373734.jpg';

        const parsedLinks =
          typeof publishingLinks === 'string'
            ? publishingLinks
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : [];

        const enableMon = monitoringEnabled === 'true' || monitoringEnabled === true ? 1 : 0;

        db.prepare(`
          INSERT INTO videos (id, user_id, registration_id, title, description, category, publishing_links, creator_name, original_file_url, thumbnail_url, sha256_hash, duration_sec, resolution, file_size_bytes, registration_status, monitoring_enabled, is_demo, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Protected', ?, 0, ?)
        `).run(
          videoId,
          userId,
          regId,
          String(title).trim(),
          String(description || '').trim(),
          String(category || 'Digital Video').trim(),
          JSON.stringify(parsedLinks),
          String(creatorName || req.user!.fullName).trim(),
          fileUrl,
          thumbUrl,
          verifiedSha,
          Number(durationSec) || 10,
          String(resolution || '1280x720'),
          fileSizeBytes,
          enableMon,
          confirmedTimestamp
        );

        const parsedFrames = JSON.parse(String(perceptualHashes || '[]'));
        const parsedAudio = JSON.parse(String(audioFingerprint || '[]'));
        const parsedTs = JSON.parse(String(frameTimestamps || '[]'));

        db.prepare(`
          INSERT INTO fingerprints (id, video_id, perceptual_hashes, audio_fingerprint, frame_timestamps, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          `fp_${videoId}`,
          videoId,
          JSON.stringify(parsedFrames),
          JSON.stringify(parsedAudio),
          JSON.stringify(parsedTs),
          confirmedTimestamp
        );

        db.prepare(`
          INSERT INTO blockchain_records (id, video_id, registration_id, content_hash, wallet_address, contract_address, transaction_hash, block_number, network, status, is_demo, registered_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Polygon Amoy Testnet', 'Confirmed', 0, ?)
        `).run(
          `bc_${videoId}`,
          videoId,
          regId,
          `0x${verifiedSha}`,
          finalWallet,
          finalContractAddress,
          cleanTxHash,
          finalBlock,
          confirmedTimestamp
        );

        if (enableMon) {
          db.prepare(`
            INSERT INTO monitoring_jobs (id, video_id, platform, mode, interval_hours, status, last_scan, next_scan, candidates_checked, matches_found, is_demo)
            VALUES (?, ?, 'YouTube', 'Continuous Monitoring', 6, ?, ?, ?, 0, 0, ?)
          `).run(
            `job_${videoId}`,
            videoId,
            process.env.YOUTUBE_API_KEY ? 'Active' : 'Requires API Access',
            now,
            new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
            process.env.YOUTUBE_API_KEY ? 0 : 1
          );
        }

        db.prepare(`
          INSERT INTO notifications (id, user_id, title, message, type, related_page, related_id, is_read, is_demo, created_at)
          VALUES (?, ?, ?, ?, 'blockchain', 'my-content', ?, 0, 0, ?)
        `).run(
          `notif_${crypto.randomUUID().slice(0, 10)}`,
          userId,
          'Content Fingerprint & Proof Registered',
          `${String(title).trim()} registered (${regId}) with SHA-256 ${verifiedSha.slice(0, 12)}...`,
          videoId,
          now
        );

        const row = db
          .prepare('SELECT * FROM videos WHERE id = ?')
          .get(videoId) as Record<string, unknown>;
        res.status(201).json({ video: mapVideoRow(row) });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Failed to register video';
        res.status(500).json({ error: message });
      }
    }
  );

  // Copyright Scanner Engine (YouTube API / URL check / Local Fingerprint Comparison + Search Grounding)
  router.post('/scanner/run', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const {
        videoId,
        videoContext,
        platforms,
        suspectedUrl,
        suspectedTitle,
        suspectedSha256,
        suspectedPerceptualHashes,
        suspectedAudioFingerprint,
        suspectedThumbnailDataUrl,
        includeSearchGrounding,
      } = req.body ?? {};

      const videoRow = db
        .prepare('SELECT * FROM videos WHERE id = ? AND user_id = ?')
        .get(String(videoId || ''), userId) as Record<string, unknown> | undefined;

      const ctx = videoContext && typeof videoContext === 'object' ? (videoContext as Record<string, unknown>) : null;
      if (!videoRow && !ctx) {
        res.status(404).json({ error: 'Selected protected video not found in your vault.' });
        return;
      }

      const originalVideo = videoRow
        ? mapVideoRow(videoRow)
        : {
            id: String(ctx?.id || videoId || 'vid_cloud'),
            title: String(ctx?.title || 'Protected Video'),
            creatorName: String(ctx?.creatorName || req.user!.fullName),
            publishingLinks: Array.isArray(ctx?.publishingLinks) ? ctx.publishingLinks.map(String) : [],
            thumbnailUrl: String(ctx?.thumbnailUrl || '/src/assets/images/thumb_kinetic_synth_1795749372653.jpg'),
            sha256Hash: String(ctx?.sha256Hash || ''),
            fingerprint: {
              perceptualHashes: Array.isArray(ctx?.perceptualHashes) ? (ctx.perceptualHashes as FrameFingerprint[]) : [],
              audioFingerprint: Array.isArray(ctx?.audioFingerprint) ? ctx.audioFingerprint.map(Number) : [],
            },
          };

      const persistToSqlite = Boolean(videoRow);
      const selectedPlatforms: string[] = Array.isArray(platforms) && platforms.length > 0 ? platforms : ['YouTube'];
      const now = new Date().toISOString();

      if (suspectedUrl && !isSafeExternalUrl(String(suspectedUrl))) {
        res.status(400).json({ error: 'Please provide a valid public http(s) video URL.' });
        return;
      }

      let groundingResult = null;
      let groundingError: string | null = null;
      if (includeSearchGrounding) {
        try {
          groundingResult = await searchCopyrightGroundingWithGemini({
            videoTitle: originalVideo.title,
            creatorName: originalVideo.creatorName,
            platforms: selectedPlatforms,
            publishingLinks: originalVideo.publishingLinks,
            suspectedUrl: suspectedUrl ? String(suspectedUrl).trim() : undefined,
          });
        } catch (gErr: unknown) {
          groundingError = gErr instanceof Error ? gErr.message : 'Live web search grounding unavailable.';
        }
      }

      // 1. If local suspected video fingerprints were supplied, execute real perceptual & audio comparison
      if (Array.isArray(suspectedPerceptualHashes) && suspectedPerceptualHashes.length > 0) {
        const origFrames: FrameFingerprint[] = originalVideo.fingerprint?.perceptualHashes ?? [];
        const suspFrames: FrameFingerprint[] = suspectedPerceptualHashes;
        const exactSha =
          Boolean(suspectedSha256) &&
          Boolean(originalVideo.sha256Hash) &&
          String(suspectedSha256).toLowerCase() === originalVideo.sha256Hash.toLowerCase();

        const seqReport = analyzeFrameSequenceMatch(origFrames, suspFrames, exactSha);
        const origAudio: number[] = originalVideo.fingerprint?.audioFingerprint ?? [];
        const suspAudio: number[] = Array.isArray(suspectedAudioFingerprint)
          ? suspectedAudioFingerprint
          : [];
        const audioSim = exactSha ? 100 : computeAudioSimilarity(origAudio, suspAudio);
        const classification = classifySimilarity(seqReport.visualSimilarity, audioSim);

        const aiSummary =
          'Local perceptual dHash and spectral audio comparison completed. Review frame timestamps or click Refresh AI Analysis for Gemini forensic commentary.';

        const matchId = `match_${crypto.randomUUID().slice(0, 10)}`;
        const platformLabel = suspectedUrl
          ? String(suspectedUrl).includes('instagram')
            ? 'Instagram'
            : String(suspectedUrl).includes('facebook')
              ? 'Facebook'
              : String(suspectedUrl).includes('tiktok')
                ? 'TikTok'
                : String(suspectedUrl).includes('youtube') || String(suspectedUrl).includes('youtu.be')
                  ? 'YouTube'
                  : 'Public Web'
          : 'Local Comparison';

        const suspectedThumb =
          typeof suspectedThumbnailDataUrl === 'string' && suspectedThumbnailDataUrl.startsWith('data:image/')
            ? suspectedThumbnailDataUrl
            : originalVideo.thumbnailUrl;
        const uploaderLabel = suspectedUrl ? new URL(String(suspectedUrl)).hostname : 'Local Uploaded File';
        const urlLabel = String(suspectedUrl || 'local://uploaded-comparison');
        const titleLabel = String(suspectedTitle || 'Suspected Clip Comparison');

        if (persistToSqlite) {
          db.prepare(`
            INSERT INTO copyright_matches (id, video_id, suspected_title, suspected_uploader, suspected_url, suspected_thumbnail_url, platform, visual_similarity, audio_similarity, matching_frame_count, total_frames_compared, similarity_classification, matched_segments, detected_modifications, detection_status, ai_analysis_summary, is_demo, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Needs Review', ?, 0, ?)
          `).run(
            matchId,
            originalVideo.id,
            titleLabel,
            uploaderLabel,
            urlLabel,
            suspectedThumb,
            platformLabel,
            seqReport.visualSimilarity,
            audioSim,
            seqReport.matchingFrameCount,
            seqReport.totalFramesCompared,
            classification,
            JSON.stringify(seqReport.matchedSegments),
            JSON.stringify(seqReport.detectedModifications),
            aiSummary,
            now
          );

          db.prepare(`
            INSERT INTO platform_scans (id, video_id, platform, scan_status, videos_discovered, fingerprints_compared, is_demo, scanned_at)
            VALUES (?, ?, ?, ?, 1, ?, 0, ?)
          `).run(
            `scan_${crypto.randomUUID().slice(0, 8)}`,
            originalVideo.id,
            platformLabel,
            seqReport.matchingFrameCount > 0 ? 'Match Detected' : 'Low Similarity',
            seqReport.totalFramesCompared,
            now
          );

          db.prepare(`
            INSERT INTO notifications (id, user_id, title, message, type, related_page, related_id, is_read, is_demo, created_at)
            VALUES (?, ?, ?, ?, 'match', 'results', ?, 0, 0, ?)
          `).run(
            `notif_${crypto.randomUUID().slice(0, 10)}`,
            userId,
            `Scan Complete: ${classification}`,
            `${originalVideo.title} scored ${seqReport.visualSimilarity}% visual similarity against supplied clip.`,
            matchId,
            now
          );
        }

        const matchObject = {
          id: matchId,
          videoId: originalVideo.id,
          videoTitle: originalVideo.title,
          originalThumbnailUrl: originalVideo.thumbnailUrl,
          suspectedThumbnailUrl: suspectedThumb,
          suspectedTitle: titleLabel,
          suspectedUploader: uploaderLabel,
          suspectedUrl: urlLabel,
          platform: platformLabel,
          visualSimilarity: seqReport.visualSimilarity,
          audioSimilarity: audioSim,
          matchingFrameCount: seqReport.matchingFrameCount,
          totalFramesCompared: seqReport.totalFramesCompared,
          similarityClassification: classification,
          matchedSegments: seqReport.matchedSegments,
          detectedModifications: seqReport.detectedModifications,
          detectionStatus: 'Needs Review',
          aiAnalysisSummary: aiSummary,
          isDemo: false,
          createdAt: now,
        };

        res.json({
          mode: 'LOCAL_FINGERPRINT_COMPARISON',
          match: matchObject,
          youtubeDiscovery: null,
          groundingResult,
          groundingError,
          scanSummary: {
            videoId: originalVideo.id,
            platform: platformLabel,
            scanStatus: seqReport.matchingFrameCount > 0 ? 'Match Detected' : 'Low Similarity',
            videosDiscovered: 1,
            fingerprintsCompared: seqReport.totalFramesCompared,
            isDemo: false,
            scannedAt: now,
          },
        });
        return;
      }

      // 2. Otherwise run platform candidate discovery (YouTube Data API v3 + URL submission)
      let ytDiscovery = null;
      if (selectedPlatforms.includes('YouTube')) {
        ytDiscovery = await searchYouTubeCandidates(originalVideo.title, 4);
      }

      const scanId = `scan_${crypto.randomUUID().slice(0, 8)}`;
      const discoveredCount = ytDiscovery?.candidates.length ?? (suspectedUrl ? 1 : 0);
      const isDemoScan = !ytDiscovery?.configured && !suspectedUrl && !groundingResult;
      const scanStatus = suspectedUrl
        ? 'URL Queued for Media Upload'
        : groundingResult
          ? 'Live Search Grounding Completed'
          : ytDiscovery?.configured
            ? 'Live YouTube Candidates Discovered'
            : 'Demo Discovery Completed';
      const fingerprintsCompared =
        discoveredCount * (originalVideo.fingerprint?.perceptualHashes.length ?? 4);

      if (persistToSqlite) {
        db.prepare(`
          INSERT INTO platform_scans (id, video_id, platform, scan_status, videos_discovered, fingerprints_compared, is_demo, scanned_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          scanId,
          originalVideo.id,
          selectedPlatforms.join(', '),
          scanStatus,
          discoveredCount,
          fingerprintsCompared,
          isDemoScan ? 1 : 0,
          now
        );

        db.prepare(`
          INSERT INTO notifications (id, user_id, title, message, type, related_page, related_id, is_read, is_demo, created_at)
          VALUES (?, ?, ?, ?, 'scan', 'scanner', ?, 0, ?, ?)
        `).run(
          `notif_${crypto.randomUUID().slice(0, 10)}`,
          userId,
          'Platform Discovery Sweep Finished',
          `Discovered ${discoveredCount} candidate(s) across ${selectedPlatforms.join(', ')} for ${originalVideo.title}.`,
          originalVideo.id,
          isDemoScan ? 1 : 0,
          now
        );
      }

      res.json({
        mode: groundingResult
          ? 'LIVE_SEARCH_GROUNDING'
          : ytDiscovery?.configured
            ? 'LIVE_PLATFORM_DISCOVERY'
            : 'DEMO_DISCOVERY',
        youtubeDiscovery: ytDiscovery,
        groundingResult,
        groundingError,
        suspectedUrlSubmitted: suspectedUrl || null,
        scanSummary: {
          videoId: originalVideo.id,
          platform: selectedPlatforms.join(', '),
          scanStatus,
          videosDiscovered: discoveredCount,
          fingerprintsCompared,
          isDemo: isDemoScan,
          scannedAt: now,
        },
        notice: suspectedUrl
          ? 'Direct media extraction from third-party platforms is restricted by platform policies. Upload the suspected clip file locally to compute exact dHash frame-by-frame similarity.'
          : ytDiscovery?.notice ?? 'Discovery scan recorded.',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Scan execution failed.';
      res.status(500).json({ error: msg });
    }
  });

  // Detection Results
  router.get('/matches', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT cm.* FROM copyright_matches cm
         JOIN videos v ON v.id = cm.video_id
         WHERE v.user_id = ?
         ORDER BY cm.created_at DESC`
      )
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json({ matches: rows.map(mapMatchRow) });
  });

  router.patch('/matches/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { detectionStatus } = req.body ?? {};
    const validStatuses = new Set(['Needs Review', 'Reviewed', 'Confirmed Match', 'Dismissed']);
    if (!validStatuses.has(String(detectionStatus))) {
      res.status(400).json({ error: 'Invalid detection status.' });
      return;
    }

    const row = db
      .prepare(
        `SELECT cm.id FROM copyright_matches cm
         JOIN videos v ON v.id = cm.video_id
         WHERE cm.id = ? AND v.user_id = ?`
      )
      .get(req.params.id, req.user!.id);

    if (!row) {
      res.status(404).json({ error: 'Match record not found.' });
      return;
    }

    db.prepare('UPDATE copyright_matches SET detection_status = ? WHERE id = ?').run(
      String(detectionStatus),
      req.params.id
    );

    const updated = db
      .prepare('SELECT * FROM copyright_matches WHERE id = ?')
      .get(req.params.id) as Record<string, unknown>;
    res.json({ match: mapMatchRow(updated) });
  });

  // Gemini AI Match Insight Endpoint (supports SQLite or Cloud Firestore matchContext)
  router.post('/ai/analyze-similarity', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { matchId, matchContext } = req.body ?? {};
      const row = db
        .prepare(
          `SELECT cm.*, v.title as video_title
           FROM copyright_matches cm
           JOIN videos v ON v.id = cm.video_id
           WHERE cm.id = ? AND v.user_id = ?`
        )
        .get(String(matchId || ''), req.user!.id) as Record<string, unknown> | undefined;

      const ctx = matchContext && typeof matchContext === 'object' ? (matchContext as Record<string, unknown>) : null;
      if (!row && !ctx) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const insight = await analyzeMatchWithGemini({
        originalTitle: String(row ? row.video_title : ctx?.originalTitle || 'Protected Video'),
        suspectedTitle: String(row ? row.suspected_title : ctx?.suspectedTitle || 'Suspected Match'),
        platform: String(row ? row.platform : ctx?.platform || 'Public Web'),
        visualSimilarity: Number(row ? row.visual_similarity : ctx?.visualSimilarity || 0),
        audioSimilarity: Number(row ? row.audio_similarity : ctx?.audioSimilarity || 0),
        detectedModifications: row
          ? JSON.parse(String(row.detected_modifications || '[]'))
          : Array.isArray(ctx?.detectedModifications)
            ? ctx.detectedModifications.map(String)
            : [],
      });

      const formatted = `${insight.summary} Recommended action: ${insight.recommendedAction} (${insight.confidenceNote})`;
      if (row) {
        db.prepare('UPDATE copyright_matches SET ai_analysis_summary = ? WHERE id = ?').run(
          formatted,
          String(matchId)
        );
      }

      res.json({ insight, summary: formatted });
    } catch (err: unknown) {
      res.status(502).json({ error: formatApiErrorMessage(err) });
    }
  });

  // Live Google Search Grounding (Public Re-upload Discovery & Platform DMCA Policy Lookup)
  router.post('/ai/search-grounding', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { videoTitle, creatorName, platforms, publishingLinks, suspectedUrl } = req.body ?? {};
      if (!videoTitle || typeof videoTitle !== 'string') {
        res.status(400).json({ error: 'videoTitle is required for Search Grounding.' });
        return;
      }
      if (suspectedUrl && !isSafeExternalUrl(String(suspectedUrl))) {
        res.status(400).json({ error: 'Please provide a valid public http(s) URL.' });
        return;
      }

      const result = await searchCopyrightGroundingWithGemini({
        videoTitle: videoTitle.trim(),
        creatorName: String(creatorName || req.user!.fullName).trim(),
        platforms: Array.isArray(platforms) ? platforms.map(String) : ['YouTube', 'Instagram', 'TikTok'],
        publishingLinks: Array.isArray(publishingLinks) ? publishingLinks.map(String) : [],
        suspectedUrl: suspectedUrl ? String(suspectedUrl).trim() : undefined,
      });

      res.json(result);
    } catch (err: unknown) {
      res.status(502).json({ error: formatApiErrorMessage(err) });
    }
  });

  router.post('/ai/platform-policy', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { platform, videoTitle, suspectedUrl } = req.body ?? {};
      if (!platform || typeof platform !== 'string') {
        res.status(400).json({ error: 'platform is required for policy lookup.' });
        return;
      }
      const result = await searchPlatformPolicyWithGemini({
        platform: platform.trim(),
        videoTitle: String(videoTitle || 'Protected Video').trim(),
        suspectedUrl: suspectedUrl && isSafeExternalUrl(String(suspectedUrl)) ? String(suspectedUrl).trim() : undefined,
      });
      res.json(result);
    } catch (err: unknown) {
      res.status(502).json({ error: formatApiErrorMessage(err) });
    }
  });

  // AI Media Studio: Create & Edit Images (gemini-nano-banana-2.1)
  router.post('/ai/image', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { prompt, aspectRatio, imageSize, sourceImageBase64, sourceImageMimeType } = req.body ?? {};
      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'A text prompt is required to create or edit an image.' });
        return;
      }

      const allowedRatios = new Set(['1:1', '16:9', '9:16', '4:3', '3:4']);
      const safeRatio = allowedRatios.has(String(aspectRatio))
        ? (String(aspectRatio) as '1:1' | '16:9' | '9:16' | '4:3' | '3:4')
        : '1:1';
      const safeSize = imageSize === '2K' || imageSize === '4K' ? imageSize : '1K';

      let cleanBase64: string | undefined;
      let cleanMime: string | undefined;
      if (typeof sourceImageBase64 === 'string' && sourceImageBase64.trim()) {
        const raw = sourceImageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
        if (raw.length > 15 * 1024 * 1024) {
          res.status(400).json({ error: 'Uploaded image is too large (max ~10 MB).' });
          return;
        }
        cleanBase64 = raw;
        cleanMime =
          typeof sourceImageMimeType === 'string' && sourceImageMimeType.startsWith('image/')
            ? sourceImageMimeType
            : 'image/png';
      }

      const result = await generateOrEditImageWithGemini({
        prompt: prompt.trim(),
        aspectRatio: safeRatio,
        imageSize: safeSize,
        sourceImageBase64: cleanBase64,
        sourceImageMimeType: cleanMime,
      });
      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Image generation failed.';
      res.status(502).json({ error: msg });
    }
  });

  // AI Media Studio: Animate Image into Video (gemini-omni-1.2-flash via Interactions API)
  router.post('/ai/animate-image', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { imageBase64, mimeType, prompt, aspectRatio, duration } = req.body ?? {};
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Upload a source photo before generating a video.' });
        return;
      }
      if (aspectRatio !== '16:9' && aspectRatio !== '9:16') {
        res.status(400).json({ error: 'Aspect ratio must be 16:9 (landscape) or 9:16 (portrait).' });
        return;
      }

      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
      if (cleanBase64.length > 15 * 1024 * 1024) {
        res.status(400).json({ error: 'Uploaded photo is too large (max ~10 MB).' });
        return;
      }
      const cleanMime =
        typeof mimeType === 'string' && mimeType.startsWith('image/') ? mimeType : 'image/png';
      const safeDuration = duration === '5s' || duration === '10s' ? duration : '3s';

      const result = await animateImageToVideoWithGemini({
        imageBase64: cleanBase64,
        mimeType: cleanMime,
        prompt:
          typeof prompt === 'string' && prompt.trim()
            ? prompt.trim()
            : 'Subtle cinematic camera motion and ambient lighting.',
        aspectRatio,
        duration: safeDuration,
      });
      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Video animation failed.';
      res.status(502).json({ error: msg });
    }
  });

  // Monitoring Jobs
  router.get('/monitoring', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT mj.*, v.title as video_title
         FROM monitoring_jobs mj
         JOIN videos v ON v.id = mj.video_id
         WHERE v.user_id = ?
         ORDER BY mj.last_scan DESC`
      )
      .all(req.user!.id) as Array<Record<string, unknown>>;

    res.json({
      jobs: rows.map((j) => ({
        id: String(j.id),
        videoId: String(j.video_id),
        videoTitle: String(j.video_title),
        platform: String(j.platform),
        mode: String(j.mode),
        intervalHours: Number(j.interval_hours),
        status: String(j.status),
        lastScan: String(j.last_scan),
        nextScan: String(j.next_scan),
        candidatesChecked: Number(j.candidates_checked),
        matchesFound: Number(j.matches_found),
        isDemo: Boolean(j.is_demo),
      })),
    });
  });

  router.post('/monitoring', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { videoId, platform, mode, intervalHours } = req.body ?? {};
    const videoRow = db
      .prepare('SELECT id, title FROM videos WHERE id = ? AND user_id = ?')
      .get(String(videoId || ''), req.user!.id) as { id: string; title: string } | undefined;

    if (!videoRow) {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    const jobId = `job_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date();
    const hours = Number(intervalHours) || 6;
    const plat = String(platform || 'YouTube');
    const requiresApi =
      (plat === 'YouTube' && !process.env.YOUTUBE_API_KEY) ||
      plat === 'Instagram' ||
      plat === 'Facebook';

    const status =
      mode === 'Manual Scan'
        ? 'No Match'
        : requiresApi
          ? 'Requires API Access'
          : 'Active';

    db.prepare(`
      INSERT INTO monitoring_jobs (id, video_id, platform, mode, interval_hours, status, last_scan, next_scan, candidates_checked, matches_found, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
    `).run(
      jobId,
      videoRow.id,
      plat,
      String(mode || 'Continuous Monitoring'),
      hours,
      status,
      now.toISOString(),
      new Date(now.getTime() + hours * 3600 * 1000).toISOString(),
      requiresApi ? 1 : 0
    );

    res.status(201).json({ id: jobId, status });
  });

  router.patch('/monitoring/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { status, runNow } = req.body ?? {};
    const job = db
      .prepare(
        `SELECT mj.*, v.title as video_title
         FROM monitoring_jobs mj
         JOIN videos v ON v.id = mj.video_id
         WHERE mj.id = ? AND v.user_id = ?`
      )
      .get(req.params.id, req.user!.id) as Record<string, unknown> | undefined;

    if (!job) {
      res.status(404).json({ error: 'Monitoring job not found.' });
      return;
    }

    const now = new Date();
    if (runNow) {
      const nextScan = new Date(now.getTime() + Number(job.interval_hours) * 3600 * 1000).toISOString();
      const newCount = Number(job.candidates_checked) + 12;
      db.prepare(
        'UPDATE monitoring_jobs SET last_scan = ?, next_scan = ?, candidates_checked = ? WHERE id = ?'
      ).run(now.toISOString(), nextScan, newCount, req.params.id);

      db.prepare(`
        INSERT INTO platform_scans (id, video_id, platform, scan_status, videos_discovered, fingerprints_compared, is_demo, scanned_at)
        VALUES (?, ?, ?, 'Cycle Executed', 12, 48, ?, ?)
      `).run(
        `scan_${crypto.randomUUID().slice(0, 8)}`,
        String(job.video_id),
        String(job.platform),
        Number(job.is_demo),
        now.toISOString()
      );
    } else if (status) {
      db.prepare('UPDATE monitoring_jobs SET status = ? WHERE id = ?').run(
        String(status),
        req.params.id
      );
    }

    const updated = db
      .prepare(
        `SELECT mj.*, v.title as video_title
         FROM monitoring_jobs mj
         JOIN videos v ON v.id = mj.video_id
         WHERE mj.id = ?`
      )
      .get(req.params.id) as Record<string, unknown>;

    res.json({
      job: {
        id: String(updated.id),
        videoId: String(updated.video_id),
        videoTitle: String(updated.video_title),
        platform: String(updated.platform),
        mode: String(updated.mode),
        intervalHours: Number(updated.interval_hours),
        status: String(updated.status),
        lastScan: String(updated.last_scan),
        nextScan: String(updated.next_scan),
        candidatesChecked: Number(updated.candidates_checked),
        matchesFound: Number(updated.matches_found),
        isDemo: Boolean(updated.is_demo),
      },
    });
  });

  // Blockchain Records
  router.get('/blockchain', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT br.*, v.title as video_title, v.creator_name
         FROM blockchain_records br
         JOIN videos v ON v.id = br.video_id
         WHERE v.user_id = ?
         ORDER BY br.registered_at DESC`
      )
      .all(req.user!.id) as Array<Record<string, unknown>>;

    res.json({
      records: rows.map((bc) => ({
        id: String(bc.id),
        videoId: String(bc.video_id),
        videoTitle: String(bc.video_title),
        creatorName: String(bc.creator_name),
        registrationId: String(bc.registration_id),
        contentHash: String(bc.content_hash),
        walletAddress: String(bc.wallet_address),
        contractAddress: String(bc.contract_address || ''),
        transactionHash: String(bc.transaction_hash),
        blockNumber: Number(bc.block_number),
        network: String(bc.network),
        status: String(bc.status),
        isDemo: Boolean(bc.is_demo),
        registeredAt: String(bc.registered_at),
      })),
    });
  });

  // Evidence Reports
  router.get('/reports', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT er.*, cm.suspected_url, cm.suspected_uploader, cm.platform, cm.visual_similarity, cm.audio_similarity, cm.detected_modifications, cm.matched_segments,
                v.id as video_id, v.title as video_title, v.creator_name, v.sha256_hash, v.registration_id,
                br.transaction_hash
         FROM evidence_reports er
         JOIN copyright_matches cm ON cm.id = er.match_id
         JOIN videos v ON v.id = cm.video_id
         LEFT JOIN blockchain_records br ON br.video_id = v.id
         WHERE v.user_id = ?
         ORDER BY er.created_at DESC`
      )
      .all(req.user!.id) as Array<Record<string, unknown>>;

    res.json({
      reports: rows.map((r) => ({
        id: String(r.id),
        matchId: String(r.match_id),
        videoId: String(r.video_id),
        videoTitle: String(r.video_title),
        creatorName: String(r.creator_name),
        originalSha256: String(r.sha256_hash),
        registrationId: String(r.registration_id),
        transactionHash: String(r.transaction_hash || 'Pending'),
        suspectedUrl: String(r.suspected_url),
        suspectedUploader: String(r.suspected_uploader),
        platform: String(r.platform),
        visualSimilarity: Number(r.visual_similarity),
        audioSimilarity: Number(r.audio_similarity),
        detectedModifications: JSON.parse(String(r.detected_modifications || '[]')),
        matchedSegments: JSON.parse(String(r.matched_segments || '[]')),
        reportUrl: String(r.report_url),
        isDemo: Boolean(r.is_demo),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/reports', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const { matchId } = req.body ?? {};
    const matchRow = db
      .prepare(
        `SELECT cm.*, v.user_id, v.title as video_title, v.creator_name, v.sha256_hash, v.registration_id, br.transaction_hash
         FROM copyright_matches cm
         JOIN videos v ON v.id = cm.video_id
         LEFT JOIN blockchain_records br ON br.video_id = v.id
         WHERE cm.id = ? AND v.user_id = ?`
      )
      .get(String(matchId || ''), req.user!.id) as Record<string, unknown> | undefined;

    if (!matchRow) {
      res.status(404).json({ error: 'Match record not found.' });
      return;
    }

    const reportId = `rep_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO evidence_reports (id, match_id, report_url, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(reportId, String(matchId), `/api/reports/${reportId}/json`, Number(matchRow.is_demo), now);

    res.status(201).json({
      report: {
        id: reportId,
        matchId: String(matchId),
        videoId: String(matchRow.video_id),
        videoTitle: String(matchRow.video_title),
        creatorName: String(matchRow.creator_name),
        originalSha256: String(matchRow.sha256_hash),
        registrationId: String(matchRow.registration_id),
        transactionHash: String(matchRow.transaction_hash || 'Pending'),
        suspectedUrl: String(matchRow.suspected_url),
        suspectedUploader: String(matchRow.suspected_uploader),
        platform: String(matchRow.platform),
        visualSimilarity: Number(matchRow.visual_similarity),
        audioSimilarity: Number(matchRow.audio_similarity),
        detectedModifications: JSON.parse(String(matchRow.detected_modifications || '[]')),
        matchedSegments: JSON.parse(String(matchRow.matched_segments || '[]')),
        reportUrl: `/api/reports/${reportId}/json`,
        isDemo: Boolean(matchRow.is_demo),
        createdAt: now,
      },
    });
  });

  // Notifications
  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const rows = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.user!.id) as Array<Record<string, unknown>>;

    res.json({
      notifications: rows.map((n) => ({
        id: String(n.id),
        userId: String(n.user_id),
        title: String(n.title),
        message: String(n.message),
        type: String(n.type),
        relatedPage: String(n.related_page || ''),
        relatedId: String(n.related_id || ''),
        isRead: Boolean(n.is_read),
        isDemo: Boolean(n.is_demo),
        createdAt: String(n.created_at),
      })),
    });
  });

  router.patch('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.params.id === 'all') {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    } else {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
        req.params.id,
        req.user!.id
      );
    }
    res.json({ ok: true });
  });

  router.delete('/notifications/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    db.prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?').run(
      req.params.id,
      req.user!.id
    );
    res.json({ ok: true });
  });

  router.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  router.use((err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    const status =
      typeof err === 'object' && err && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: formatApiErrorMessage(err),
    });
  });

  return router;
}
