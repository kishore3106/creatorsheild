import { useState } from 'react';
import { Download, FileText, Info, Plus } from 'lucide-react';
import { api } from '../services/api';
import { createReportInFirestore } from '../services/firestoreStore';
import type { CopyrightMatch, EvidenceReport, ProtectedVideo } from '../types/creatorshield';
import { shortenHash } from '../utils/blockchain';
import { downloadEvidenceReportPdf } from '../utils/pdfReport';

interface ReportsPageProps {
  reports: EvidenceReport[];
  matches: CopyrightMatch[];
  videos: ProtectedVideo[];
  cloudUid: string | null;
  onReportCreated: (report: EvidenceReport) => void;
}

export function ReportsPage({ reports, matches, videos, cloudUid, onReportCreated }: ReportsPageProps) {
  const [selectedMatchId, setSelectedMatchId] = useState(matches[0]?.id || '');
  const [creating, setCreating] = useState(false);
  const [activeReport, setActiveReport] = useState<EvidenceReport | null>(reports[0] || null);

  const currentReport = activeReport || reports[0] || null;

  const handleCreate = async () => {
    const targetMatchId = selectedMatchId || matches[0]?.id || '';
    if (!targetMatchId) return;
    setCreating(true);
    try {
      if (cloudUid) {
        const match = matches.find((m) => m.id === targetMatchId);
        const video = videos.find((v) => v.id === match?.videoId);
        if (match && video) {
          const rep = await createReportInFirestore(cloudUid, video, match);
          onReportCreated(rep);
          setActiveReport(rep);
        }
      } else {
        const res = await api.createReport(targetMatchId);
        onReportCreated(res.report);
        setActiveReport(res.report);
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Evidence Reports</h2>
          <p className="text-sm text-[#A3A3A3]">
            Exportable technical forensic reports combining blockchain registration proof and similarity metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedMatchId}
            onChange={(e) => setSelectedMatchId(e.target.value)}
            aria-label="Select match for report generation"
            className="h-10 px-3 rounded-lg bg-[#191919] border border-white/15 text-xs text-white max-w-[240px]"
          >
            {matches.map((m) => (
              <option key={m.id} value={m.id}>
                {m.platform}: {m.suspectedTitle.slice(0, 32)}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={creating || !selectedMatchId}
            onClick={handleCreate}
            className="h-10 px-4 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] disabled:opacity-50 text-[#101010] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{creating ? 'Building...' : 'Generate Report'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Report List */}
        <div className="lg:col-span-4 space-y-2.5">
          {reports.length === 0 ? (
            <div className="p-6 rounded-xl border border-white/10 bg-[#191919] text-sm text-[#A3A3A3]">
              No reports generated yet. Select a detection match above to generate one.
            </div>
          ) : (
            reports.map((rep) => (
              <button
                key={rep.id}
                type="button"
                onClick={() => setActiveReport(rep)}
                className={`w-full text-left p-4 rounded-xl border transition-colors space-y-1.5 ${
                  currentReport?.id === rep.id
                    ? 'border-[#F5D547] bg-[#191919]'
                    : 'border-white/10 bg-[#141414] hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-[#F5D547]">{rep.id}</span>
                  <span className="text-[#A3A3A3]">{rep.platform}</span>
                </div>
                <div className="text-sm font-medium text-white truncate">{rep.videoTitle}</div>
                <div className="text-xs text-[#A3A3A3] tabular-nums">
                  Visual {rep.visualSimilarity}% · {new Date(rep.createdAt).toLocaleDateString()}
                  {rep.isDemo ? ' · DEMO DATA' : ''}
                </div>
              </button>
            ))
          )}
        </div>

        {/* Report Preview & PDF Export */}
        <div className="lg:col-span-8">
          {currentReport ? (
            <div className="p-6 sm:p-8 rounded-xl border border-white/10 bg-[#191919] space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-mono text-[#F5D547]">
                    <FileText className="w-4 h-4" />
                    <span>{currentReport.id}</span>
                    {currentReport.isDemo && <span className="text-[#F5A623]">· DEMO DATA</span>}
                  </div>
                  <h3 className="font-display text-xl font-bold text-white mt-1">
                    {currentReport.videoTitle}
                  </h3>
                  <p className="text-xs text-[#A3A3A3] mt-1">
                    Generated {new Date(currentReport.createdAt).toUTCString()}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => downloadEvidenceReportPdf(currentReport)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  <span>Export PDF Report</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 rounded-lg bg-[#101010] border border-white/10">
                  <div className="text-[#A3A3A3]">Creator Details</div>
                  <div className="text-white font-medium mt-1">{currentReport.creatorName}</div>
                </div>
                <div className="p-3.5 rounded-lg bg-[#101010] border border-white/10">
                  <div className="text-[#A3A3A3]">Registration ID</div>
                  <div className="font-mono text-[#F5D547] mt-1">{currentReport.registrationId}</div>
                </div>
                <div className="sm:col-span-2 p-3.5 rounded-lg bg-[#101010] border border-white/10">
                  <div className="text-[#A3A3A3]">Original SHA-256 Digest</div>
                  <div className="font-mono text-white break-all mt-1">{currentReport.originalSha256}</div>
                </div>
                <div className="sm:col-span-2 p-3.5 rounded-lg bg-[#101010] border border-white/10">
                  <div className="text-[#A3A3A3]">Blockchain Proof Transaction Hash</div>
                  <div className="font-mono text-white break-all mt-1">
                    {shortenHash(currentReport.transactionHash, 24, 20)}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-[#101010] border border-white/10">
                  <div className="text-[#A3A3A3]">Suspected Platform & Account</div>
                  <div className="text-white font-medium mt-1">
                    {currentReport.platform} · {currentReport.suspectedUploader}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-[#101010] border border-white/10">
                  <div className="text-[#A3A3A3]">Similarity Analysis</div>
                  <div className="font-mono text-[#F5D547] tabular-nums mt-1">
                    Visual {currentReport.visualSimilarity}% · Audio {currentReport.audioSimilarity}%
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-[#F5A623]/30 bg-[#F5A623]/5 flex items-start gap-2.5 text-xs text-[#A3A3A3]">
                <Info className="w-4 h-4 text-[#F5A623] shrink-0 mt-0.5" />
                <span>
                  Machine-generated similarity scores and perceptual hash alignments provide technical supporting evidence and are distinct from legally adjudicated copyright ownership.
                </span>
              </div>
            </div>
          ) : (
            <div className="p-12 rounded-xl border border-white/10 bg-[#191919] text-center text-sm text-[#A3A3A3]">
              Select a report on the left or generate a new evidence package.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
