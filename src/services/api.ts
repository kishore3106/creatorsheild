import type {
  BlockchainRecord,
  CopyrightMatch,
  DashboardSummary,
  EvidenceReport,
  GeneratedImageResult,
  GeneratedVideoResult,
  IntegrationStatus,
  MonitoringJob,
  NotificationItem,
  PlatformScan,
  ProtectedVideo,
  SearchGroundingResult,
  UserProfile,
} from '../types/creatorshield';
import { formatApiErrorMessage, normalizeSearchGroundingResult } from '../utils/grounding';

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

async function apiFetch<T>(path: string, init: RequestInit = {}, retryAttempt = 0): Promise<T> {
  const headers = new Headers(init.headers);
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api${path}`, { ...init, headers });
  const text = await res.text();
  const looksLikeHtml = /^\s*<!doctype html|^\s*<html/i.test(text);

  if (looksLikeHtml && retryAttempt === 0) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return apiFetch<T>(path, init, 1);
  }

  let data: unknown = {};
  let parsedAsJson = true;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    parsedAsJson = false;
    data = { error: text };
  }

  if (!res.ok) {
    const rawMsg =
      typeof data === 'object' && data && 'error' in data
        ? (data as { error: unknown }).error
        : `Request failed (${res.status})`;
    throw new Error(formatApiErrorMessage(rawMsg));
  }

  if (!parsedAsJson && text.trim().length > 0) {
    throw new Error(formatApiErrorMessage(text));
  }

  return data as T;
}

export const api = {
  // Auth
  loginDemo: () => apiFetch<{ token: string; user: UserProfile }>('/auth/demo', { method: 'POST' }),
  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: UserProfile }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (payload: {
    fullName: string;
    email: string;
    username: string;
    password: string;
    walletAddress?: string;
  }) =>
    apiFetch<{ token: string; user: UserProfile }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  forgotPassword: (email: string) =>
    apiFetch<{ sent: boolean; message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  // Status & Public Verification
  getIntegrationStatus: () => apiFetch<IntegrationStatus>('/integrations/status'),
  verifyBlockchainRecord: (query: string) =>
    apiFetch<{ verified: boolean; record: (BlockchainRecord & { videoTitle?: string; creatorName?: string; sha256Hash?: string }) | null }>(
      `/blockchain/verify?q=${encodeURIComponent(query)}`
    ),

  // Dashboard & Profile
  getDashboard: () => apiFetch<DashboardSummary>('/dashboard'),
  updateProfile: (payload: Partial<UserProfile>) =>
    apiFetch<{ user: UserProfile }>('/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Videos
  getVideos: () => apiFetch<{ videos: ProtectedVideo[] }>('/videos'),
  checkDuplicateHash: (sha256Hash: string) =>
    apiFetch<{
      duplicate: boolean;
      existingRecord: {
        registrationId: string;
        title: string;
        transactionHash: string;
        walletAddress: string;
        contractAddress: string;
        registeredAt: string;
      } | null;
    }>(`/videos/check-duplicate?hash=${encodeURIComponent(sha256Hash)}`),
  registerVideo: (formData: FormData) =>
    apiFetch<{ video: ProtectedVideo }>('/videos/register', {
      method: 'POST',
      body: formData,
    }),

  // Scanner & Matches
  runScan: async (payload: Record<string, unknown>) => {
    const res = await apiFetch<{
      mode: string;
      match?: CopyrightMatch;
      youtubeDiscovery?: {
        configured: boolean;
        source: string;
        notice: string;
        candidates: Array<{
          videoId: string;
          title: string;
          channelTitle: string;
          publishedAt: string;
          thumbnailUrl: string;
          watchUrl: string;
          viewCount?: string;
          isDemo: boolean;
        }>;
      } | null;
      groundingResult?: SearchGroundingResult | null;
      groundingError?: string | null;
      scanSummary?: Omit<PlatformScan, 'id'>;
      suspectedUrlSubmitted?: string | null;
      notice?: string;
    }>('/scanner/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return {
      ...res,
      groundingResult: res.groundingResult
        ? normalizeSearchGroundingResult(res.groundingResult)
        : null,
      groundingError: res.groundingError ? formatApiErrorMessage(res.groundingError) : null,
    };
  },
  getMatches: () => apiFetch<{ matches: CopyrightMatch[] }>('/matches'),
  updateMatchStatus: (matchId: string, detectionStatus: CopyrightMatch['detectionStatus']) =>
    apiFetch<{ match: CopyrightMatch }>(`/matches/${matchId}`, {
      method: 'PATCH',
      body: JSON.stringify({ detectionStatus }),
    }),
  analyzeMatchAi: (
    matchId: string,
    matchContext?: {
      originalTitle: string;
      suspectedTitle: string;
      platform: string;
      visualSimilarity: number;
      audioSimilarity: number;
      detectedModifications: string[];
    }
  ) =>
    apiFetch<{ summary: string }>('/ai/analyze-similarity', {
      method: 'POST',
      body: JSON.stringify({ matchId, matchContext }),
    }),
  searchGrounding: async (payload: {
    videoTitle: string;
    creatorName: string;
    platforms: string[];
    publishingLinks?: string[];
    suspectedUrl?: string;
  }) => {
    const res = await apiFetch<SearchGroundingResult>('/ai/search-grounding', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return normalizeSearchGroundingResult(res);
  },
  searchPlatformPolicy: async (payload: {
    platform: string;
    videoTitle: string;
    suspectedUrl?: string;
  }) => {
    const res = await apiFetch<SearchGroundingResult>('/ai/platform-policy', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return normalizeSearchGroundingResult(res);
  },
  generateOrEditImage: (payload: {
    prompt: string;
    aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
    imageSize?: '1K' | '2K' | '4K';
    sourceImageBase64?: string;
    sourceImageMimeType?: string;
  }) =>
    apiFetch<GeneratedImageResult>('/ai/image', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  animateImageToVideo: (payload: {
    imageBase64: string;
    mimeType: string;
    prompt: string;
    aspectRatio: '16:9' | '9:16';
    duration?: '3s' | '5s' | '10s';
  }) =>
    apiFetch<GeneratedVideoResult>('/ai/animate-image', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Monitoring
  getMonitoringJobs: () => apiFetch<{ jobs: MonitoringJob[] }>('/monitoring'),
  createMonitoringJob: (payload: {
    videoId: string;
    platform: string;
    mode: string;
    intervalHours: number;
  }) =>
    apiFetch<{ id: string; status: string }>('/monitoring', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateMonitoringJob: (jobId: string, payload: { status?: string; runNow?: boolean }) =>
    apiFetch<{ job: MonitoringJob }>(`/monitoring/${jobId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Blockchain
  getBlockchainRecords: () =>
    apiFetch<{ records: Array<BlockchainRecord & { videoTitle: string; creatorName: string }> }>(
      '/blockchain'
    ),

  // Reports
  getReports: () => apiFetch<{ reports: EvidenceReport[] }>('/reports'),
  createReport: (matchId: string) =>
    apiFetch<{ report: EvidenceReport }>('/reports', {
      method: 'POST',
      body: JSON.stringify({ matchId }),
    }),

  // Notifications
  getNotifications: () => apiFetch<{ notifications: NotificationItem[] }>('/notifications'),
  markNotificationRead: (id: string) =>
    apiFetch<{ ok: boolean }>(`/notifications/${id}/read`, { method: 'PATCH' }),
  deleteNotification: (id: string) =>
    apiFetch<{ ok: boolean }>(`/notifications/${id}`, { method: 'DELETE' }),
};
