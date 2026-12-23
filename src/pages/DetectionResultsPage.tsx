import { useState } from 'react';
import {
  Check,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  SearchCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { MediaThumb } from '../components/MediaThumb';
import { StatusText } from '../components/StatusText';
import { api } from '../services/api';
import {
  createReportInFirestore,
  updateMatchInFirestore,
} from '../services/firestoreStore';
import type {
  CopyrightMatch,
  EvidenceReport,
  ProtectedVideo,
  SearchGroundingResult,
} from '../types/creatorshield';
import { formatApiErrorMessage, normalizeSearchGroundingResult } from '../utils/grounding';

interface DetectionResultsPageProps {
  matches: CopyrightMatch[];
  videos: ProtectedVideo[];
  cloudUid: string | null;
  selectedMatchId: string | null;
  onSelectMatchId: (id: string) => void;
  onMatchUpdated: (updated: CopyrightMatch) => void;
  onReportGenerated: (report: EvidenceReport) => void;
}

export function DetectionResultsPage({
  matches,
  videos,
  cloudUid,
  selectedMatchId,
  onSelectMatchId,
  onMatchUpdated,
  onReportGenerated,
}: DetectionResultsPageProps) {
  const activeMatch = matches.find((m) => m.id === selectedMatchId) || matches[0] || null;
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [showFrameCompare, setShowFrameCompare] = useState(true);
  const [policyGuide, setPolicyGuide] = useState<SearchGroundingResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!activeMatch) {
    return (
      <div className="p-12 rounded-xl border border-white/10 bg-[#191919] text-center space-y-3">
        <h2 className="font-display text-xl font-bold text-white">No Detection Matches Yet</h2>
        <p className="text-sm text-[#A3A3A3]">
          Run a scan in the Copyright Scanner to compare your registered videos against suspected re-uploads.
        </p>
      </div>
    );
  }

  const handleStatusUpdate = async (status: CopyrightMatch['detectionStatus']) => {
    setError(null);
    setBusyAction(status);
    try {
      if (cloudUid) {
        await updateMatchInFirestore(cloudUid, activeMatch.id, { detectionStatus: status });
        onMatchUpdated({ ...activeMatch, detectionStatus: status });
      } else {
        const res = await api.updateMatchStatus(activeMatch.id, status);
        onMatchUpdated(res.match);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update match status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateReport = async () => {
    setError(null);
    setBusyAction('report');
    try {
      if (cloudUid) {
        const video = videos.find((v) => v.id === activeMatch.videoId);
        if (!video) {
          throw new Error('Parent protected video metadata not found in workspace.');
        }
        const report = await createReportInFirestore(cloudUid, video, activeMatch);
        onReportGenerated(report);
      } else {
        const res = await api.createReport(activeMatch.id);
        onReportGenerated(res.report);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create evidence report.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAiInsight = async () => {
    setError(null);
    setBusyAction('ai');
    try {
      const res = await api.analyzeMatchAi(activeMatch.id, {
        originalTitle: activeMatch.videoTitle,
        suspectedTitle: activeMatch.suspectedTitle,
        platform: activeMatch.platform,
        visualSimilarity: activeMatch.visualSimilarity,
        audioSimilarity: activeMatch.audioSimilarity,
        detectedModifications: activeMatch.detectedModifications,
      });
      if (cloudUid) {
        await updateMatchInFirestore(cloudUid, activeMatch.id, { aiAnalysisSummary: res.summary });
      }
      onMatchUpdated({ ...activeMatch, aiAnalysisSummary: res.summary });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gemini AI analysis unavailable.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePolicyLookup = async () => {
    setError(null);
    setBusyAction('policy');
    try {
      const res = await api.searchPlatformPolicy({
        platform: activeMatch.platform,
        videoTitle: activeMatch.videoTitle,
        suspectedUrl: activeMatch.suspectedUrl?.startsWith('http')
          ? activeMatch.suspectedUrl
          : undefined,
      });
      setPolicyGuide(normalizeSearchGroundingResult(res));
    } catch (err: unknown) {
      setPolicyGuide(null);
      setError(formatApiErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">AI Detection Results</h2>
          <p className="text-sm text-[#A3A3A3]">
            Side-by-side perceptual frame alignment, audio correlation, and modification analysis.
          </p>
        </div>
        <span className="text-xs font-mono text-[#A3A3A3] tabular-nums">
          {matches.length} detection records
        </span>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-[#F05252]/40 bg-[#F05252]/10 text-sm text-[#F05252]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Match Selector Sidebar */}
        <div className="lg:col-span-4 space-y-2.5">
          {matches.map((m) => {
            const isSelected = m.id === activeMatch.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMatchId(m.id)}
                className={`w-full text-left p-4 rounded-xl border transition-colors space-y-2 ${
                  isSelected
                    ? 'border-[#F5D547] bg-[#191919]'
                    : 'border-white/10 bg-[#141414] hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-[#F5D547]">
                    {m.platform} {m.isDemo ? '· DEMO DATA' : ''}
                  </span>
                  <StatusText status={m.detectionStatus} />
                </div>
                <div className="font-medium text-sm text-white line-clamp-1">{m.suspectedTitle}</div>
                <div className="flex items-center justify-between text-xs text-[#A3A3A3] font-mono tabular-nums">
                  <span>Visual {m.visualSimilarity}%</span>
                  <span>Audio {m.audioSimilarity}%</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Side-by-Side Comparison Workspace */}
        <div className="lg:col-span-8 space-y-6">
          <div className="p-6 rounded-xl border border-white/10 bg-[#191919] space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-xs text-[#F5D547] font-medium">
                  {activeMatch.similarityClassification} · {activeMatch.platform}
                </div>
                <h3 className="font-display text-xl font-bold text-white mt-0.5">
                  {activeMatch.suspectedTitle}
                </h3>
                <p className="text-xs text-[#A3A3A3] mt-1">
                  Uploader: {activeMatch.suspectedUploader} · Detected{' '}
                  {new Date(activeMatch.createdAt).toLocaleString()}
                </p>
              </div>
              <StatusText status={activeMatch.detectionStatus} />
            </div>

            {/* Side-by-Side Thumbnails */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-xs font-medium text-[#A3A3A3]">Original Protected Video</div>
                <div className="rounded-lg overflow-hidden border border-white/15 aspect-video bg-[#101010]">
                  <MediaThumb
                    src={activeMatch.originalThumbnailUrl}
                    alt={activeMatch.videoTitle}
                    className="w-full h-full"
                  />
                </div>
                <div className="text-xs text-white font-medium truncate">{activeMatch.videoTitle}</div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-[#F5D547]">Suspected Match Candidate</div>
                <div className="rounded-lg overflow-hidden border border-[#F5D547]/40 aspect-video bg-[#101010]">
                  <MediaThumb
                    src={activeMatch.suspectedThumbnailUrl}
                    alt={activeMatch.suspectedTitle}
                    className="w-full h-full"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-white font-medium truncate">
                    {activeMatch.suspectedUploader}
                  </span>
                  {activeMatch.suspectedUrl.startsWith('http') && (
                    <a
                      href={activeMatch.suspectedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#F5D547] hover:underline shrink-0"
                    >
                      <span>Open URL</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* Quantitative Scores */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-lg bg-[#101010] border border-white/10">
                <div className="text-[11px] text-[#A3A3A3]">Visual Similarity</div>
                <div className="font-mono text-xl font-bold text-[#F5D547] tabular-nums mt-1">
                  {activeMatch.visualSimilarity}%
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#101010] border border-white/10">
                <div className="text-[11px] text-[#A3A3A3]">Audio Similarity</div>
                <div className="font-mono text-xl font-bold text-white tabular-nums mt-1">
                  {activeMatch.audioSimilarity}%
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#101010] border border-white/10">
                <div className="text-[11px] text-[#A3A3A3]">Matching Frames</div>
                <div className="font-mono text-xl font-bold text-white tabular-nums mt-1">
                  {activeMatch.matchingFrameCount}/{activeMatch.totalFramesCompared}
                </div>
              </div>
              <div className="p-3.5 rounded-lg bg-[#101010] border border-white/10">
                <div className="text-[11px] text-[#A3A3A3]">Classification</div>
                <div className="text-xs font-semibold text-white mt-2">
                  {activeMatch.similarityClassification}
                </div>
              </div>
            </div>

            {/* Detected Modifications */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-[#A3A3A3]">Detected Alterations</div>
              <div className="text-sm text-white">
                {(activeMatch.detectedModifications?.length ?? 0) > 0
                  ? activeMatch.detectedModifications.join(' · ')
                  : 'No structural alterations flagged'}
              </div>
            </div>

            {/* Frame-by-Frame Segment Timeline */}
            {showFrameCompare && (
              <div className="p-4 rounded-xl bg-[#101010] border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-white">
                    Frame-by-Frame Matched Segments (Highlighted Timestamps)
                  </h4>
                  <span className="text-[11px] font-mono text-[#A3A3A3]">
                    {activeMatch.matchedSegments?.length ?? 0} aligned segment(s)
                  </span>
                </div>
                {(activeMatch.matchedSegments?.length ?? 0) === 0 ? (
                  <p className="text-xs text-[#A3A3A3]">No contiguous segment alignment above threshold.</p>
                ) : (
                  <div className="space-y-2">
                    {(activeMatch.matchedSegments || []).map((seg, i) => (
                      <div
                        key={i}
                        className="p-3 rounded-lg bg-[#191919] border border-[#F5D547]/30 flex flex-wrap items-center justify-between gap-2 text-xs font-mono"
                      >
                        <span className="text-white tabular-nums">
                          Original: {seg.originalStartSec}s – {seg.originalEndSec}s
                        </span>
                        <span className="text-[#F5D547] tabular-nums">
                          Suspected: {seg.suspectedStartSec}s – {seg.suspectedEndSec}s
                        </span>
                        <span className="text-[#25C98A] tabular-nums">
                          {seg.frameSimilarity}% frame match
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* AI Forensic Summary + Disclaimer */}
            <div className="p-4 rounded-xl bg-[#101010] border border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#F5D547]">Forensic Analysis Notes</span>
                <button
                  type="button"
                  disabled={busyAction === 'ai'}
                  onClick={handleAiInsight}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-white hover:text-[#F5D547] transition-colors"
                >
                  {busyAction === 'ai' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[#F5D547]" />
                  )}
                  <span>Refresh AI Analysis</span>
                </button>
              </div>
              <p className="text-xs text-[#A3A3A3] leading-relaxed">
                {activeMatch.aiAnalysisSummary ||
                  'Perceptual frame hash comparison indicates overlapping visual structure.'}
              </p>
              <div className="pt-2 border-t border-white/10 flex items-start gap-2 text-[11px] text-[#F5A623]">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Similarity percentages are machine-generated technical indicators and do not constitute legal determination of copyright infringement.
                </span>
              </div>
            </div>

            {/* Action Bar */}
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowFrameCompare((v) => !v)}
                className="px-3.5 py-2 rounded-lg border border-white/15 hover:border-[#F5D547] text-xs font-medium text-white transition-colors"
              >
                {showFrameCompare ? 'Hide Frame Timeline' : 'Compare Frames'}
              </button>

              <button
                type="button"
                disabled={busyAction === 'report'}
                onClick={handleGenerateReport}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-xs font-semibold transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{busyAction === 'report' ? 'Generating...' : 'Generate Evidence Report'}</span>
              </button>

              <button
                type="button"
                disabled={busyAction === 'Reviewed'}
                onClick={() => handleStatusUpdate('Reviewed')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#25C98A]/40 text-[#25C98A] hover:bg-[#25C98A]/10 text-xs font-medium transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Mark Reviewed</span>
              </button>

              <button
                type="button"
                disabled={busyAction === 'Dismissed'}
                onClick={() => handleStatusUpdate('Dismissed')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 text-[#A3A3A3] hover:text-white text-xs font-medium transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>Dismiss Match</span>
              </button>

              <button
                type="button"
                disabled={busyAction === 'policy'}
                onClick={handlePolicyLookup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 hover:border-[#F5D547] text-xs font-medium text-white transition-colors"
              >
                {busyAction === 'policy' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F5D547]" />
                ) : (
                  <SearchCheck className="w-3.5 h-3.5 text-[#F5D547]" />
                )}
                <span>Search Platform Takedown Policy</span>
              </button>
            </div>

            {policyGuide && (() => {
              const sources = Array.isArray(policyGuide.sources) ? policyGuide.sources : [];
              return (
                <div className="p-4 rounded-xl bg-[#101010] border border-[#F5D547]/40 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#F5D547]">
                      <SearchCheck className="w-4 h-4" />
                      <span>Live Google Search Grounding · {activeMatch.platform} Copyright Policy</span>
                    </div>
                  </div>
                  <div className="text-xs text-white whitespace-pre-line leading-relaxed">
                    {policyGuide.summary}
                  </div>
                  {sources.length > 0 && (
                    <div className="pt-2 border-t border-white/10 space-y-1.5">
                      <div className="text-[11px] font-medium text-[#A3A3A3]">
                        Official Reference Links
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {sources.map((src) => (
                          <a
                            key={src.uri}
                            href={src.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/15 hover:border-[#F5D547] text-[11px] text-[#F5D547] transition-colors"
                          >
                            <span className="truncate max-w-[220px]">{src.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
}
