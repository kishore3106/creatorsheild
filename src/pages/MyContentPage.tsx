import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Fingerprint,
  Link2,
  Plus,
  ScanSearch,
  Search,
} from 'lucide-react';
import { MediaThumb } from '../components/MediaThumb';
import { StatusText } from '../components/StatusText';
import type { AppPage, ProtectedVideo } from '../types/creatorshield';
import { shortenHash } from '../utils/blockchain';
import { downloadRegistrationCertificatePdf } from '../utils/pdfReport';

interface MyContentPageProps {
  videos: ProtectedVideo[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onNavigate: (page: AppPage) => void;
  onScanVideo: (videoId: string) => void;
}

export function MyContentPage({
  videos,
  searchQuery,
  onSearchChange,
  onNavigate,
  onScanVideo,
}: MyContentPageProps) {
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [inspectVideo, setInspectVideo] = useState<ProtectedVideo | null>(null);

  const categories = ['All', ...Array.from(new Set(videos.map((v) => v.category)))];

  const filtered = videos.filter((v) => {
    const matchesCat = categoryFilter === 'All' || v.category === categoryFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      v.title.toLowerCase().includes(q) ||
      v.sha256Hash.toLowerCase().includes(q) ||
      v.registrationId.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  const handleCopySha = (id: string, sha: string) => {
    navigator.clipboard?.writeText(sha);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">My Protected Content</h2>
          <p className="text-sm text-[#A3A3A3]">
            Registered original videos with cryptographic SHA-256 digests and perceptual frame signatures.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('register')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Register New Content</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-lg bg-[#191919] border border-white/10">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-[#F5D547] text-[#101010]'
                  : 'text-[#A3A3A3] hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#A3A3A3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter by title, ID, or SHA-256..."
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#191919] border border-white/10 text-sm text-white placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#F5D547]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-12 rounded-xl border border-white/10 bg-[#191919] text-center space-y-4">
          <p className="text-base font-medium text-white">No protected videos match your filter.</p>
          <p className="text-sm text-[#A3A3A3]">
            Register a new original video to generate its SHA-256 hash, perceptual fingerprint, and Polygon record.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="px-5 py-2.5 rounded-lg bg-[#F5D547] text-[#101010] font-semibold text-sm"
          >
            Register Content
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((video) => (
            <article
              key={video.id}
              className="rounded-xl border border-white/10 bg-[#191919] overflow-hidden flex flex-col"
            >
              <div className="relative aspect-video bg-[#101010]">
                <MediaThumb src={video.thumbnailUrl} alt={video.title} className="w-full h-full" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-mono text-[#F5D547] truncate">
                      {video.registrationId} {video.isDemo ? '· DEMO DATA' : ''}
                    </div>
                    <h3 className="font-display text-lg font-semibold text-white truncate">
                      {video.title}
                    </h3>
                  </div>
                  <span className="font-mono text-xs text-white/90 tabular-nums shrink-0">
                    {video.durationSec}s · {video.resolution}
                  </span>
                </div>
              </div>

              <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-[#A3A3A3]">
                    <span>
                      {video.category} · {new Date(video.createdAt).toLocaleDateString()}
                    </span>
                    <StatusText status={video.registrationStatus} />
                  </div>

                  <div className="p-3 rounded-lg bg-[#101010] border border-white/10 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#A3A3A3]">SHA-256 Digest</div>
                      <div className="font-mono text-xs text-white truncate">
                        {shortenHash(video.sha256Hash, 16, 12)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopySha(video.id, video.sha256Hash)}
                      aria-label={`Copy SHA-256 for ${video.title}`}
                      className="p-2 rounded hover:bg-white/10 text-[#A3A3A3] hover:text-white transition-colors shrink-0"
                    >
                      {copiedId === video.id ? (
                        <Check className="w-4 h-4 text-[#25C98A]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setInspectVideo(video)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 hover:border-[#F5D547] text-xs font-medium text-white transition-colors"
                    >
                      <Fingerprint className="w-3.5 h-3.5 text-[#F5D547]" />
                      <span>Fingerprints</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadRegistrationCertificatePdf(video)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 hover:border-[#F5D547] text-xs font-medium text-white transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-[#F5D547]" />
                      <span>Certificate</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onScanVideo(video.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-xs font-semibold transition-colors"
                  >
                    <ScanSearch className="w-3.5 h-3.5" />
                    <span>Scan Platforms</span>
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Fingerprint Inspection Modal */}
      {inspectVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fp-modal-title"
        >
          <div className="max-w-2xl w-full rounded-2xl border border-white/15 bg-[#191919] p-6 space-y-5 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="fp-modal-title" className="font-display text-xl font-bold text-white">
                  {inspectVideo.title}
                </h3>
                <p className="text-xs font-mono text-[#F5D547] mt-1">{inspectVideo.registrationId}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectVideo(null)}
                className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-[#A3A3A3] hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[#A3A3A3]">Full SHA-256 Content Hash</div>
              <div className="p-3 rounded-lg bg-[#101010] border border-white/10 font-mono text-xs text-white break-all">
                {inspectVideo.sha256Hash}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[#A3A3A3]">
                Perceptual Frame Signatures (64-bit dHash Sequence)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(inspectVideo.fingerprint?.perceptualHashes ?? []).map((f, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg bg-[#101010] border border-white/10 flex items-center justify-between text-xs font-mono"
                  >
                    <span className="text-[#F5D547] tabular-nums">{f.timestampSec}s</span>
                    <span className="text-white">{f.dHash}</span>
                    <span className="text-[#A3A3A3] tabular-nums">Y:{f.lumaMean}</span>
                  </div>
                ))}
              </div>
            </div>

            {inspectVideo.blockchainRecord && (
              <div className="p-4 rounded-lg bg-[#101010] border border-white/10 space-y-1.5 text-xs">
                <div className="flex items-center gap-2 text-[#F5D547] font-medium">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Blockchain Proof ({inspectVideo.blockchainRecord.network})</span>
                </div>
                {inspectVideo.blockchainRecord.contractAddress && (
                  <div className="font-mono text-[#A3A3A3] break-all">
                    Contract: {inspectVideo.blockchainRecord.contractAddress}
                  </div>
                )}
                <div className="font-mono text-[#A3A3A3] break-all">
                  Tx: {inspectVideo.blockchainRecord.transactionHash}
                </div>
                <div className="font-mono text-[#A3A3A3]">
                  Block #{inspectVideo.blockchainRecord.blockNumber} · {inspectVideo.blockchainRecord.status}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
