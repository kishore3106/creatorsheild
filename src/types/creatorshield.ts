export type AppPage =
  | 'landing'
  | 'auth'
  | 'overview'
  | 'my-content'
  | 'register'
  | 'scanner'
  | 'results'
  | 'monitoring'
  | 'blockchain'
  | 'reports'
  | 'notifications'
  | 'studio'
  | 'settings';

export type SimilarityTier = 'High similarity' | 'Medium similarity' | 'Low similarity';

export type MonitoringStatus =
  | 'Active'
  | 'Scanning'
  | 'Match Found'
  | 'No Match'
  | 'Paused'
  | 'Requires API Access';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  username: string;
  initials: string;
  avatarColor: string;
  walletAddress: string;
  connectedPlatforms: string[];
  createdAt: string;
}

export interface FrameFingerprint {
  timestampSec: number;
  dHash: string;
  lumaMean: number;
}

export interface VideoFingerprint {
  id: string;
  videoId: string;
  perceptualHashes: FrameFingerprint[];
  audioFingerprint: number[];
  frameTimestamps: number[];
  createdAt: string;
}

export interface BlockchainRecord {
  id: string;
  videoId: string;
  registrationId: string;
  contentHash: string;
  walletAddress: string;
  contractAddress?: string;
  transactionHash: string;
  blockNumber: number;
  network: string;
  status: 'Confirmed' | 'Pending' | 'Simulated (Demo)';
  isDemo: boolean;
  registeredAt: string;
}

export interface OnChainVerificationResult {
  exists: boolean;
  creator: string;
  timestamp: number;
  timestampIso: string | null;
  contentHash: string;
  contractAddress: string;
  transactionHash?: string;
  blockNumber?: number;
  registrationId?: string;
  videoTitle?: string;
  creatorName?: string;
  isDemo?: boolean;
  source: 'on-chain' | 'on-chain-and-db' | 'db-only';
}

export interface ProtectedVideo {
  id: string;
  userId: string;
  registrationId: string;
  title: string;
  description: string;
  category: string;
  publishingLinks: string[];
  creatorName: string;
  originalFileUrl: string;
  thumbnailUrl: string;
  sha256Hash: string;
  durationSec: number;
  resolution: string;
  fileSizeBytes: number;
  registrationStatus: 'Protected' | 'Processing' | 'Draft';
  monitoringEnabled: boolean;
  isDemo: boolean;
  createdAt: string;
  fingerprint?: VideoFingerprint;
  blockchainRecord?: BlockchainRecord;
}

export interface MatchedSegment {
  originalStartSec: number;
  originalEndSec: number;
  suspectedStartSec: number;
  suspectedEndSec: number;
  frameSimilarity: number;
}

export interface CopyrightMatch {
  id: string;
  videoId: string;
  videoTitle: string;
  originalThumbnailUrl: string;
  suspectedThumbnailUrl: string;
  suspectedTitle: string;
  suspectedUploader: string;
  suspectedUrl: string;
  platform: 'YouTube' | 'Instagram' | 'Facebook' | 'TikTok' | 'Public Web' | 'Local Comparison';
  visualSimilarity: number;
  audioSimilarity: number;
  matchingFrameCount: number;
  totalFramesCompared: number;
  similarityClassification: SimilarityTier;
  matchedSegments: MatchedSegment[];
  detectedModifications: string[];
  detectionStatus: 'Needs Review' | 'Reviewed' | 'Confirmed Match' | 'Dismissed';
  aiAnalysisSummary?: string;
  isDemo: boolean;
  createdAt: string;
}

export interface MonitoringJob {
  id: string;
  videoId: string;
  videoTitle: string;
  platform: 'YouTube' | 'Instagram' | 'Facebook' | 'TikTok' | 'Public Web';
  mode: 'Manual Scan' | 'Continuous Monitoring';
  intervalHours: number;
  status: MonitoringStatus;
  lastScan: string;
  nextScan: string;
  candidatesChecked: number;
  matchesFound: number;
  isDemo: boolean;
}

export interface PlatformScan {
  id: string;
  videoId: string;
  platform: string;
  scanStatus: string;
  videosDiscovered: number;
  fingerprintsCompared: number;
  isDemo: boolean;
  scannedAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'registration' | 'blockchain' | 'scan' | 'match' | 'monitoring' | 'api';
  relatedPage?: AppPage;
  relatedId?: string;
  isRead: boolean;
  isDemo: boolean;
  createdAt: string;
}

export interface EvidenceReport {
  id: string;
  matchId: string;
  videoId: string;
  videoTitle: string;
  creatorName: string;
  originalSha256: string;
  registrationId: string;
  transactionHash: string;
  suspectedUrl: string;
  suspectedUploader: string;
  platform: string;
  visualSimilarity: number;
  audioSimilarity: number;
  detectedModifications: string[];
  matchedSegments: MatchedSegment[];
  reportUrl: string;
  isDemo: boolean;
  createdAt: string;
}

export interface IntegrationStatus {
  youtubeConfigured: boolean;
  geminiConfigured: boolean;
  metaConfigured: boolean;
  polygonRpcUrl: string;
  contractAddress: string | null;
  demoModeActive: boolean;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface SearchGroundingResult {
  summary: string;
  sources: GroundingSource[];
  searchQueries: string[];
}

export interface DashboardSummary {
  stats: {
    totalRegisteredVideos: number;
    blockchainRegistrations: number;
    potentialInfringements: number;
    confirmedMatches: number;
    activeMonitoringJobs: number;
  };
  recentScans: PlatformScan[];
  latestMatches: CopyrightMatch[];
  blockchainActivity: BlockchainRecord[];
  protectionBreakdown: {
    protectedOnChain: number;
    monitoredContinuously: number;
    pendingReview: number;
    dismissedOrClear: number;
  };
}

export interface GeneratedImageResult {
  imageDataUrl: string;
  mimeType: string;
  caption: string;
}

export interface GeneratedVideoResult {
  videoDataUrl: string;
  mimeType: string;
  aspectRatio: '16:9' | '9:16';
  duration: string;
}


