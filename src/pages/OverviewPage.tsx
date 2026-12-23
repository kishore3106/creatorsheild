import {
  Activity,
  ArrowUpRight,
  ExternalLink,
  Link2,
  ScanSearch,
  ShieldAlert,
  UploadCloud,
} from 'lucide-react';
import { MediaThumb } from '../components/MediaThumb';
import { StatusText } from '../components/StatusText';
import type { AppPage, CopyrightMatch, DashboardSummary } from '../types/creatorshield';
import { getExplorerTxUrl, shortenHash } from '../utils/blockchain';

interface OverviewPageProps {
  summary: DashboardSummary | null;
  loading: boolean;
  onNavigate: (page: AppPage) => void;
  onSelectMatch: (match: CopyrightMatch) => void;
}

export function OverviewPage({
  summary,
  loading,
  onNavigate,
  onSelectMatch,
}: OverviewPageProps) {
  if (loading || !summary) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl border border-white/10 bg-[#191919] animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-white/10 bg-[#191919] animate-pulse" />
      </div>
    );
  }

  const { stats, recentScans, latestMatches, blockchainActivity, protectionBreakdown } = summary;
  const totalBreakdown = Math.max(
    1,
    protectionBreakdown.protectedOnChain +
      protectionBreakdown.pendingReview +
      protectionBreakdown.dismissedOrClear
  );

  const statCards = [
    { label: 'Total Registered Videos', value: stats.totalRegisteredVideos, accent: false },
    { label: 'Blockchain Registrations', value: stats.blockchainRegistrations, accent: true },
    { label: 'Potential Infringements', value: stats.potentialInfringements, accent: false },
    { label: 'Confirmed Matches', value: stats.confirmedMatches, accent: false },
    { label: 'Active Monitoring Jobs', value: stats.activeMonitoringJobs, accent: false },
  ];

  return (
    <div className="space-y-8">
      {/* Header Action Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Protection Overview</h2>
          <p className="text-sm text-[#A3A3A3] mt-0.5">
            Cryptographic registrations, cross-platform similarity matches, and monitoring telemetry.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('scanner')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-white/15 bg-[#191919] hover:border-[#F5D547] text-sm font-medium text-white transition-colors whitespace-nowrap"
          >
            <ScanSearch className="w-4 h-4 text-[#F5D547]" />
            <span>Run Scan</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <UploadCloud className="w-4 h-4" />
            <span>Register Video</span>
          </button>
        </div>
      </div>

      {/* 5 Core KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className="p-5 rounded-xl border border-white/10 bg-[#191919] flex flex-col justify-between gap-3"
          >
            <span className="text-xs font-medium text-[#A3A3A3]">{card.label}</span>
            <div
              className={`font-display text-3xl font-bold tabular-nums ${
                card.accent ? 'text-[#F5D547]' : 'text-white'
              }`}
            >
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Content Protection Visualization + Recent Detection Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 p-6 rounded-xl border border-white/10 bg-[#191919] space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-white">Content Protection Status</h3>
              <p className="text-xs text-[#A3A3A3]">Distribution across blockchain anchoring, continuous monitoring, and match triage</p>
            </div>
            <span className="text-xs font-mono text-[#F5A623]">DEMO DATA</span>
          </div>

          <div className="space-y-4">
            {[
              {
                label: 'Anchored on Polygon Amoy',
                count: protectionBreakdown.protectedOnChain,
                color: '#F5D547',
              },
              {
                label: 'Continuous Monitoring Active',
                count: protectionBreakdown.monitoredContinuously,
                color: '#25C98A',
              },
              {
                label: 'Matches Pending Creator Review',
                count: protectionBreakdown.pendingReview,
                color: '#F5A623',
              },
              {
                label: 'Dismissed / Cleared',
                count: protectionBreakdown.dismissedOrClear,
                color: '#737373',
              },
            ].map((bar) => {
              const pct = Math.min(100, Math.round((bar.count / totalBreakdown) * 100));
              return (
                <div key={bar.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/90 font-medium">{bar.label}</span>
                    <span className="font-mono text-[#A3A3A3] tabular-nums">
                      {bar.count} records ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#101010] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(pct, 4)}%`, backgroundColor: bar.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 p-6 rounded-xl border border-white/10 bg-[#191919] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold text-white">Recent Detection Activity</h3>
            <button
              type="button"
              onClick={() => onNavigate('monitoring')}
              className="text-xs font-medium text-[#F5D547] hover:underline"
            >
              Monitoring Center
            </button>
          </div>

          {recentScans.length === 0 ? (
            <p className="text-sm text-[#A3A3A3] py-6">No scans recorded yet.</p>
          ) : (
            <div className="divide-y divide-white/10">
              {recentScans.map((scan) => (
                <div key={scan.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-white">
                      <Activity className="w-3.5 h-3.5 text-[#F5D547] shrink-0" />
                      <span className="truncate">{scan.platform} Sweep</span>
                      {scan.isDemo && <span className="text-[11px] font-mono text-[#F5A623]">DEMO</span>}
                    </div>
                    <p className="text-xs text-[#A3A3A3] tabular-nums">
                      {scan.videosDiscovered} candidates · {scan.fingerprintsCompared} frames compared
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <StatusText status={scan.scanStatus} />
                    <div className="text-[11px] font-mono text-[#A3A3A3]">
                      {new Date(scan.scannedAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Latest Potential Matches */}
      <section className="p-6 rounded-xl border border-white/10 bg-[#191919] space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">Latest Potential Matches</h3>
            <p className="text-xs text-[#A3A3A3]">
              Machine-detected perceptual and audio similarities awaiting verification
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('results')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F5D547] hover:underline whitespace-nowrap"
          >
            <span>View All Results</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {latestMatches.length === 0 ? (
          <div className="py-10 text-center space-y-3">
            <ShieldAlert className="w-8 h-8 text-[#A3A3A3] mx-auto" />
            <p className="text-sm text-[#A3A3A3]">No potential matches detected yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-[#A3A3A3]">
                  <th className="py-3 pr-4 font-medium">Original vs. Suspected</th>
                  <th className="py-3 px-4 font-medium">Platform</th>
                  <th className="py-3 px-4 font-medium text-right">Visual / Audio</th>
                  <th className="py-3 px-4 font-medium">Detected Date</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 pl-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-sm">
                {latestMatches.map((m) => (
                  <tr key={m.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3.5 pr-4">
                      <div className="flex items-center gap-3">
                        <div className="flex items-center -space-x-2 shrink-0">
                          <MediaThumb
                            src={m.originalThumbnailUrl}
                            alt={m.videoTitle}
                            className="w-12 h-8 rounded border border-white/20"
                          />
                          <MediaThumb
                            src={m.suspectedThumbnailUrl}
                            alt={m.suspectedTitle}
                            className="w-12 h-8 rounded border border-[#F5D547]/50"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-white truncate max-w-[260px]">
                            {m.suspectedTitle}
                          </div>
                          <div className="text-xs text-[#A3A3A3] truncate max-w-[260px]">
                            Orig: {m.videoTitle} {m.isDemo ? '· DEMO DATA' : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-white whitespace-nowrap">{m.platform}</td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="text-[#F5D547] font-semibold">{m.visualSimilarity}%</span>
                      <span className="text-[#A3A3A3]"> / {m.audioSimilarity}%</span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[#A3A3A3] tabular-nums whitespace-nowrap">
                      {new Date(m.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusText status={m.detectionStatus} />
                    </td>
                    <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectMatch(m)}
                        className="px-3 py-1.5 rounded-lg border border-white/15 hover:border-[#F5D547] text-xs font-medium text-white transition-colors"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Blockchain Activity */}
      <section className="p-6 rounded-xl border border-white/10 bg-[#191919] space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">Recent Blockchain Activity</h3>
            <p className="text-xs text-[#A3A3A3]">Polygon Amoy testnet registration transactions</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('blockchain')}
            className="text-xs font-semibold text-[#F5D547] hover:underline whitespace-nowrap"
          >
            All Blockchain Records
          </button>
        </div>

        <div className="divide-y divide-white/10">
          {blockchainActivity.map((bc) => (
            <div
              key={bc.id}
              className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Link2 className="w-4 h-4 text-[#F5D547] shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium text-white">
                    <span className="font-mono">{bc.registrationId}</span>
                    {bc.isDemo && <span className="text-[11px] font-mono text-[#F5A623]">DEMO DATA</span>}
                  </div>
                  <div className="text-xs font-mono text-[#A3A3A3] truncate">
                    Tx: {shortenHash(bc.transactionHash, 14, 10)} · Block #{bc.blockNumber}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <StatusText status={bc.status} />
                {!bc.isDemo && (
                  <a
                    href={getExplorerTxUrl(bc.transactionHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[#F5D547] hover:underline"
                  >
                    <span>Explorer</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
