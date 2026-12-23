import { useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileVideo,
  Globe,
  Loader2,
  Radar,
  ScanSearch,
  SearchCheck,
  Upload,
} from 'lucide-react';
import { MediaThumb } from '../components/MediaThumb';
import { api } from '../services/api';
import {
  createNotificationInFirestore,
  createPlatformScanInFirestore,
  saveMatchToFirestore,
} from '../services/firestoreStore';
import type {
  CopyrightMatch,
  IntegrationStatus,
  ProtectedVideo,
  SearchGroundingResult,
} from '../types/creatorshield';
import { SAMPLE_VIDEO_PRESETS, type SamplePresetId } from '../utils/samplePresets';
import { formatApiErrorMessage, normalizeSearchGroundingResult } from '../utils/grounding';
import { generateTestVideoBlob, processVideoFileClient } from '../utils/videoProcessor';

interface ScannerPageProps {
  videos: ProtectedVideo[];
  initialVideoId: string | null;
  cloudUid: string | null;
  creatorName: string;
  integrationStatus: IntegrationStatus | null;
  onMatchFound: (match: CopyrightMatch) => void;
}

const PLATFORMS = ['YouTube', 'Instagram', 'Facebook', 'TikTok', 'Public Web'] as const;

export function ScannerPage({
  videos,
  initialVideoId,
  cloudUid,
  creatorName,
  integrationStatus,
  onMatchFound,
}: ScannerPageProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [selectedVideoId, setSelectedVideoId] = useState(
    initialVideoId || videos[0]?.id || ''
  );
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['YouTube']);
  const [suspectedUrl, setSuspectedUrl] = useState('');
  const [suspectedFile, setSuspectedFile] = useState<File | null>(null);
  const [modifiedPresetId, setModifiedPresetId] = useState<SamplePresetId>('kinetic-orbit');
  const [generatingClip, setGeneratingClip] = useState(false);
  const [useSearchGrounding, setUseSearchGrounding] = useState(true);

  const [scanning, setScanning] = useState(false);
  const [groundingLoading, setGroundingLoading] = useState(false);
  const [scanStage, setScanStage] = useState('Idle — Ready to scan');
  const [scanProgress, setScanProgress] = useState(0);
  const [framesCompared, setFramesCompared] = useState(0);
  const [videosDiscovered, setVideosDiscovered] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [discoveryNotice, setDiscoveryNotice] = useState<string | null>(null);
  const [groundingResult, setGroundingResult] = useState<SearchGroundingResult | null>(null);
  const [groundingNotice, setGroundingNotice] = useState<string | null>(null);
  const [youtubeCandidates, setYoutubeCandidates] = useState<
    Array<{
      videoId: string;
      title: string;
      channelTitle: string;
      publishedAt: string;
      thumbnailUrl: string;
      watchUrl: string;
      viewCount?: string;
      isDemo: boolean;
    }>
  >([]);
  const [latestLocalMatch, setLatestLocalMatch] = useState<CopyrightMatch | null>(null);

  const selectedVideo = videos.find((v) => v.id === selectedVideoId) || videos[0] || null;

  const togglePlatform = (plat: string) => {
    setSelectedPlatforms((prev) =>
      prev.includes(plat) ? prev.filter((p) => p !== plat) : [...prev, plat]
    );
  };

  const handleGenerateModifiedClip = async () => {
    setError(null);
    setGeneratingClip(true);
    try {
      const modFile = await generateTestVideoBlob({
        variant: 'modified',
        presetId: modifiedPresetId,
        durationSec: 3,
      });
      setSuspectedFile(modFile);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate modified test clip.');
    } finally {
      setGeneratingClip(false);
    }
  };

  const handleSearchGroundingOnly = async () => {
    if (!selectedVideo) {
      setError('Select a registered original video first.');
      return;
    }
    setError(null);
    setGroundingNotice(null);
    setGroundingLoading(true);
    try {
      const rawRes = await api.searchGrounding({
        videoTitle: selectedVideo.title,
        creatorName: selectedVideo.creatorName || creatorName,
        platforms: selectedPlatforms,
        publishingLinks: selectedVideo.publishingLinks,
        suspectedUrl: suspectedUrl.trim() || undefined,
      });
      const res = normalizeSearchGroundingResult(rawRes);
      setGroundingResult(res);
      setVideosDiscovered(res.sources.length);

      if (cloudUid) {
        try {
          await createPlatformScanInFirestore(cloudUid, {
            videoId: selectedVideo.id,
            platform: selectedPlatforms.join(', ') || 'Public Web',
            scanStatus: 'Live Search Grounding Completed',
            videosDiscovered: res.sources.length,
            fingerprintsCompared: selectedVideo.fingerprint?.perceptualHashes?.length ?? 0,
            isDemo: false,
            scannedAt: new Date().toISOString(),
          });
        } catch (fsErr: unknown) {
          setGroundingNotice(
            `Search completed, though scan history could not sync to cloud: ${formatApiErrorMessage(fsErr)}`
          );
        }
      }
    } catch (err: unknown) {
      setGroundingResult(null);
      setGroundingNotice(formatApiErrorMessage(err));
    } finally {
      setGroundingLoading(false);
    }
  };

  const handleStartScan = async () => {
    if (!selectedVideo) {
      setError('Select a registered original video first.');
      return;
    }
    setError(null);
    setDiscoveryNotice(null);
    setGroundingResult(null);
    setGroundingNotice(null);
    setYoutubeCandidates([]);
    setLatestLocalMatch(null);
    setScanning(true);
    setScanProgress(15);
    setFramesCompared(0);
    setVideosDiscovered(0);

    try {
      let suspectedPayload: Record<string, unknown> = {};

      if (suspectedFile) {
        setScanStage('Extracting perceptual dHash & audio signature from suspected video...');
        setScanProgress(35);
        const processed = await processVideoFileClient(suspectedFile, (msg, pct) => {
          setScanStage(msg);
          setScanProgress(Math.min(75, Math.round(pct * 0.8)));
        });
        setFramesCompared(processed.perceptualHashes.length);
        setVideosDiscovered(1);
        suspectedPayload = {
          suspectedTitle: suspectedFile.name.replace(/\.[^.]+$/, ''),
          suspectedSha256: processed.sha256Hash,
          suspectedPerceptualHashes: processed.perceptualHashes,
          suspectedAudioFingerprint: processed.audioFingerprint,
          suspectedThumbnailDataUrl: processed.previewThumbnailDataUrl,
        };
      } else {
        setScanStage(`Querying ${selectedPlatforms.join(', ')} candidate discovery...`);
        setScanProgress(55);
      }

      setScanStage('Running SHA-256, perceptual dHash & spectral sequence comparison...');
      const res = await api.runScan({
        videoId: selectedVideo.id,
        videoContext: {
          id: selectedVideo.id,
          title: selectedVideo.title,
          creatorName: selectedVideo.creatorName || creatorName,
          publishingLinks: selectedVideo.publishingLinks,
          thumbnailUrl: selectedVideo.thumbnailUrl,
          sha256Hash: selectedVideo.sha256Hash,
          perceptualHashes: selectedVideo.fingerprint?.perceptualHashes ?? [],
          audioFingerprint: selectedVideo.fingerprint?.audioFingerprint ?? [],
        },
        platforms: selectedPlatforms,
        suspectedUrl: suspectedUrl.trim() || undefined,
        includeSearchGrounding: useSearchGrounding,
        ...suspectedPayload,
      });

      setScanProgress(100);
      setScanStage('Scan Complete');

      if (res.groundingResult) {
        setGroundingResult(normalizeSearchGroundingResult(res.groundingResult));
      } else if (res.groundingError) {
        setGroundingNotice(formatApiErrorMessage(res.groundingError));
      }

      if (cloudUid) {
        if (res.match) {
          await saveMatchToFirestore(cloudUid, res.match);
          await createNotificationInFirestore(cloudUid, {
            title: `Scan Complete: ${res.match.similarityClassification}`,
            message: `${selectedVideo.title} scored ${res.match.visualSimilarity}% visual similarity against supplied clip.`,
            type: 'match',
            relatedPage: 'results',
            relatedId: res.match.id,
            isDemo: false,
          });
        } else {
          await createNotificationInFirestore(cloudUid, {
            title: 'Platform Discovery Sweep Finished',
            message: `Completed scan across ${selectedPlatforms.join(', ')} for ${selectedVideo.title}.`,
            type: 'scan',
            relatedPage: 'scanner',
            relatedId: selectedVideo.id,
            isDemo: Boolean(res.scanSummary?.isDemo),
          });
        }
        if (res.scanSummary) {
          await createPlatformScanInFirestore(cloudUid, res.scanSummary);
        }
      }

      if (res.match) {
        setLatestLocalMatch(res.match);
        setFramesCompared(res.match.totalFramesCompared);
      }
      if (res.youtubeDiscovery) {
        const candidates = Array.isArray(res.youtubeDiscovery.candidates)
          ? res.youtubeDiscovery.candidates
          : [];
        setYoutubeCandidates(candidates);
        setVideosDiscovered(candidates.length);
        setDiscoveryNotice(res.youtubeDiscovery.notice);
      } else if (res.notice) {
        setDiscoveryNotice(res.notice);
      }
    } catch (err: unknown) {
      setError(formatApiErrorMessage(err));
      setScanStage('Scan interrupted');
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">AI Copyright Scanner</h2>
        <p className="text-sm text-[#A3A3A3]">
          Search supported platforms with live Google Search Grounding or compare a suspected clip against your registered fingerprints.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-[#F05252]/40 bg-[#F05252]/10 text-sm text-[#F05252]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Scanner Controls */}
        <div className="lg:col-span-7 p-6 rounded-xl border border-white/10 bg-[#191919] space-y-5">
          <div>
            <label htmlFor="scan-orig-video" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
              1. Select Registered Original Video
            </label>
            <select
              id="scan-orig-video"
              value={selectedVideo?.id || ''}
              onChange={(e) => setSelectedVideoId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
            >
              {videos.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title} ({v.registrationId})
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#A3A3A3] mb-2">
              2. Target Platforms
            </span>
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((plat) => {
                const active = selectedPlatforms.includes(plat);
                return (
                  <button
                    key={plat}
                    type="button"
                    onClick={() => togglePlatform(plat)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-[#F5D547] text-[#101010] border-[#F5D547]'
                        : 'bg-[#101010] text-[#A3A3A3] border-white/15 hover:text-white'
                    }`}
                  >
                    {plat}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#A3A3A3] mt-2">
              {integrationStatus?.youtubeConfigured
                ? 'YouTube Data API v3 & Google Search Grounding are active.'
                : 'Enable live Google Search Grounding below for real public web citations, or upload a suspected clip for local dHash frame comparison.'}
            </p>
          </div>

          <div>
            <label htmlFor="scan-suspected-url" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
              3. Suspected Video URL (Optional — YouTube, Instagram Reel, Facebook, TikTok)
            </label>
            <input
              id="scan-suspected-url"
              type="url"
              value={suspectedUrl}
              onChange={(e) => setSuspectedUrl(e.target.value)}
              placeholder="https://www.instagram.com/reel/... or https://youtube.com/watch?v=..."
              className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#F5D547]"
            />
          </div>

          <div className="p-4 rounded-xl bg-[#101010] border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-white">
                  4. Upload Suspected Copied Video (Recommended for Modified-Video Check)
                </div>
                <p className="text-[11px] text-[#A3A3A3]">
                  Compares SHA-256, 64-bit dHash frames, brightness shifts, crops, and audio spectral vectors.
                </p>
              </div>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) setSuspectedFile(file);
              }}
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-[#191919] hover:border-[#F5D547] text-xs font-medium text-white transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-[#F5D547]" />
                <span>Upload Suspected Clip</span>
              </button>
              <select
                aria-label="Sample preset for modified test clip"
                value={modifiedPresetId}
                onChange={(e) => setModifiedPresetId(e.target.value as SamplePresetId)}
                className="h-9 px-2.5 rounded-lg border border-white/15 bg-[#191919] text-xs text-white focus:outline-none focus:border-[#F5D547]"
              >
                {SAMPLE_VIDEO_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={generatingClip}
                onClick={handleGenerateModifiedClip}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 bg-[#191919] hover:border-[#F5D547] disabled:opacity-50 text-xs font-medium text-white transition-colors"
              >
                {generatingClip ? (
                  <Loader2 className="w-3.5 h-3.5 text-[#F5D547] animate-spin" />
                ) : (
                  <FileVideo className="w-3.5 h-3.5 text-[#F5D547]" />
                )}
                <span>{generatingClip ? 'Generating 3s Clip...' : 'Generate Modified 3s Clip'}</span>
              </button>
              {suspectedFile && (
                <span className="text-xs font-mono text-[#25C98A] truncate max-w-[220px]">
                  {suspectedFile.name}
                </span>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs text-white">
            <input
              type="checkbox"
              checked={useSearchGrounding}
              onChange={(e) => setUseSearchGrounding(e.target.checked)}
              className="w-4 h-4 accent-[#F5D547]"
            />
            <span>Include Live Google Search Grounding (web citations for public reposts & references)</span>
          </label>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              disabled={scanning || !selectedVideo}
              onClick={handleStartScan}
              className="flex-1 h-11 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] disabled:opacity-50 text-[#101010] font-semibold text-sm transition-colors flex items-center justify-center gap-2"
            >
              {scanning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Scanning Fingerprints...</span>
                </>
              ) : (
                <>
                  <ScanSearch className="w-4 h-4" />
                  <span>Start Copyright Scan</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={groundingLoading || scanning || !selectedVideo}
              onClick={handleSearchGroundingOnly}
              className="h-11 px-4 rounded-lg border border-white/15 bg-[#101010] hover:border-[#F5D547] disabled:opacity-50 text-white font-medium text-xs transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {groundingLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#F5D547]" />
                  <span>Searching Web...</span>
                </>
              ) : (
                <>
                  <SearchCheck className="w-4 h-4 text-[#F5D547]" />
                  <span>Search Public Web</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Futuristic Radar Scanning Visualization */}
        <div className="lg:col-span-5 p-6 rounded-xl border border-white/10 bg-[#191919] flex flex-col justify-between gap-6">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">Live Detection Radar</h3>
            <span className="font-mono text-xs text-[#F5D547] tabular-nums">{scanProgress}%</span>
          </div>

          <div className="relative mx-auto w-52 h-52 flex items-center justify-center">
            <div className="absolute inset-0 rounded-full border border-white/10" />
            <div className="absolute inset-5 rounded-full border border-white/10" />
            <div className="absolute inset-11 rounded-full border border-[#F5D547]/30" />
            <div
              className={`absolute inset-0 rounded-full ${scanning || groundingLoading ? 'animate-radar-sweep' : ''}`}
              style={{
                background:
                  'conic-gradient(from 0deg, rgba(245, 213, 71, 0.38) 0deg, rgba(245, 213, 71, 0) 75deg, transparent 360deg)',
              }}
            />
            <div className="relative z-10 w-12 h-12 rounded-full bg-[#101010] border border-[#F5D547] flex items-center justify-center">
              <Radar className="w-5 h-5 text-[#F5D547]" />
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-lg bg-[#101010] border border-white/10">
              <div className="text-[#A3A3A3]">Current Scanning Stage</div>
              <div className="font-mono text-white mt-0.5">{scanStage}</div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-lg bg-[#101010] border border-white/10">
                <div className="font-mono text-base font-bold text-white tabular-nums">
                  {selectedPlatforms.length}
                </div>
                <div className="text-[11px] text-[#A3A3A3]">Platforms</div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#101010] border border-white/10">
                <div className="font-mono text-base font-bold text-[#F5D547] tabular-nums">
                  {videosDiscovered}
                </div>
                <div className="text-[11px] text-[#A3A3A3]">Discovered</div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#101010] border border-white/10">
                <div className="font-mono text-base font-bold text-white tabular-nums">
                  {framesCompared}
                </div>
                <div className="text-[11px] text-[#A3A3A3]">Frames</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Google Search Grounding Results */}
      {groundingNotice && (
        <div className="p-4 rounded-xl border border-white/10 bg-[#191919] text-xs text-[#A3A3A3]">
          Live Google Search Grounding: {groundingNotice}
        </div>
      )}

      {groundingResult && (() => {
        const queries = Array.isArray(groundingResult.searchQueries)
          ? groundingResult.searchQueries
          : [];
        const sources = Array.isArray(groundingResult.sources)
          ? groundingResult.sources
          : [];
        return (
          <div className="p-6 rounded-xl border border-[#F5D547]/40 bg-[#191919] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#F5D547]">
                <SearchCheck className="w-4 h-4" />
                <span>Live Google Search Grounding Results</span>
              </div>
              {queries.length > 0 && (
                <span className="text-[11px] font-mono text-[#A3A3A3]">
                  Queries: {queries.join(' · ')}
                </span>
              )}
            </div>

            <div className="text-sm text-white whitespace-pre-line leading-relaxed">
              {groundingResult.summary}
            </div>

            {sources.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-white/10">
                <div className="text-xs font-medium text-[#A3A3A3]">
                  Grounded Web Citations ({sources.length})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {sources.map((src) => (
                    <a
                      key={src.uri}
                      href={src.uri}
                      target="_blank"
                      rel="noreferrer"
                      className="p-3 rounded-lg bg-[#101010] border border-white/10 hover:border-[#F5D547] flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">{src.title}</div>
                        <div className="text-[11px] font-mono text-[#A3A3A3] truncate">{src.uri}</div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-[#F5D547] shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Results from Scan */}
      {discoveryNotice && (
        <div className="p-4 rounded-xl border border-[#F5D547]/30 bg-[#191919] text-xs text-white flex items-center gap-2.5">
          <Globe className="w-4 h-4 text-[#F5D547] shrink-0" />
          <span>{discoveryNotice}</span>
        </div>
      )}

      {latestLocalMatch && (
        <div className="p-6 rounded-xl border border-[#25C98A]/40 bg-[#191919] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#25C98A]">
              <CheckCircle2 className="w-4 h-4" />
              <span>Local Perceptual & Audio Comparison Recorded</span>
            </div>
            <h3 className="font-display text-lg font-bold text-white">
              {latestLocalMatch.similarityClassification} — Visual {latestLocalMatch.visualSimilarity}% · Audio{' '}
              {latestLocalMatch.audioSimilarity}%
            </h3>
            <p className="text-xs text-[#A3A3A3]">
              Matched {latestLocalMatch.matchingFrameCount} of {latestLocalMatch.totalFramesCompared} sampled frames.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onMatchFound(latestLocalMatch)}
            className="px-5 py-2.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-sm font-semibold whitespace-nowrap shrink-0"
          >
            Inspect Frame Comparison
          </button>
        </div>
      )}

      {youtubeCandidates.length > 0 && (
        <div className="p-6 rounded-xl border border-white/10 bg-[#191919] space-y-4">
          <h3 className="font-display text-lg font-semibold text-white">
            Discovered Platform Candidates
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {youtubeCandidates.map((c) => (
              <div
                key={c.videoId}
                className="p-4 rounded-xl border border-white/10 bg-[#101010] flex gap-4 items-center"
              >
                <MediaThumb src={c.thumbnailUrl} alt={c.title} className="w-28 h-16 rounded-lg shrink-0" />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-sm font-medium text-white truncate">{c.title}</div>
                  <div className="text-xs text-[#A3A3A3] truncate">
                    {c.channelTitle} {c.isDemo ? '· DEMO DATA' : ''}
                  </div>
                  <a
                    href={c.watchUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[#F5D547] hover:underline"
                  >
                    <span>Open Candidate URL</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

