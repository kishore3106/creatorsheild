import { useState, type FormEvent } from 'react';
import { Activity, Pause, Play, Plus, RefreshCw } from 'lucide-react';
import { StatusText } from '../components/StatusText';
import { api } from '../services/api';
import {
  createMonitoringJobInFirestore,
  updateMonitoringJobInFirestore,
} from '../services/firestoreStore';
import type { MonitoringJob, ProtectedVideo } from '../types/creatorshield';

interface MonitoringPageProps {
  jobs: MonitoringJob[];
  videos: ProtectedVideo[];
  cloudUid: string | null;
  onRefresh: () => void;
}

export function MonitoringPage({ jobs, videos, cloudUid, onRefresh }: MonitoringPageProps) {
  const [videoId, setVideoId] = useState(videos[0]?.id || '');
  const [platform, setPlatform] = useState<MonitoringJob['platform']>('YouTube');
  const [mode, setMode] = useState<MonitoringJob['mode']>('Continuous Monitoring');
  const [intervalHours, setIntervalHours] = useState(6);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const handleCreateJob = async (e: FormEvent) => {
    e.preventDefault();
    const targetVideoId = videoId || videos[0]?.id || '';
    if (!targetVideoId) return;
    setCreating(true);
    try {
      if (cloudUid) {
        const video = videos.find((v) => v.id === targetVideoId);
        await createMonitoringJobInFirestore(cloudUid, {
          videoId: targetVideoId,
          videoTitle: video?.title || 'Protected Video',
          platform,
          mode,
          intervalHours,
          status: mode === 'Manual Scan' ? 'No Match' : 'Active',
        });
      } else {
        await api.createMonitoringJob({ videoId: targetVideoId, platform, mode, intervalHours });
      }
      onRefresh();
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (job: MonitoringJob) => {
    setBusyId(job.id);
    try {
      const nextStatus: MonitoringJob['status'] = job.status === 'Paused' ? 'Active' : 'Paused';
      if (cloudUid) {
        await updateMonitoringJobInFirestore(cloudUid, job, { status: nextStatus });
      } else {
        await api.updateMonitoringJob(job.id, { status: nextStatus });
      }
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleRunNow = async (job: MonitoringJob) => {
    setBusyId(job.id);
    try {
      if (cloudUid) {
        await updateMonitoringJobInFirestore(cloudUid, job, { runNow: true });
      } else {
        await api.updateMonitoringJob(job.id, { runNow: true });
      }
      onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">Monitoring Center</h2>
        <p className="text-sm text-[#A3A3A3]">
          Schedule recurring platform discovery sweeps or manage manual scan policies for registered videos.
        </p>
      </div>

      {/* Create Monitoring Job Bar */}
      <form
        onSubmit={handleCreateJob}
        className="p-5 rounded-xl border border-white/10 bg-[#191919] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
      >
        <div>
          <label htmlFor="mon-video" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
            Protected Video
          </label>
          <select
            id="mon-video"
            value={videoId}
            onChange={(e) => setVideoId(e.target.value)}
            className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-xs text-white"
          >
            {videos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.title}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="mon-platform" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
            Platform
          </label>
          <select
            id="mon-platform"
            value={platform}
            onChange={(e) => setPlatform(e.target.value as MonitoringJob['platform'])}
            className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-xs text-white"
          >
            <option value="YouTube">YouTube</option>
            <option value="Instagram">Instagram</option>
            <option value="Facebook">Facebook</option>
            <option value="TikTok">TikTok</option>
            <option value="Public Web">Public Web</option>
          </select>
        </div>

        <div>
          <label htmlFor="mon-mode" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
            Scanning Mode
          </label>
          <select
            id="mon-mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as MonitoringJob['mode'])}
            className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-xs text-white"
          >
            <option value="Continuous Monitoring">Continuous Monitoring</option>
            <option value="Manual Scan">Manual Scan</option>
          </select>
        </div>

        <div>
          <label htmlFor="mon-interval" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
            Cadence
          </label>
          <select
            id="mon-interval"
            value={intervalHours}
            onChange={(e) => setIntervalHours(Number(e.target.value))}
            className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-xs text-white"
          >
            <option value={6}>Every 6 hours</option>
            <option value={12}>Every 12 hours</option>
            <option value={24}>Every 24 hours</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={creating || !videoId}
          className="h-10 px-4 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{creating ? 'Scheduling...' : 'Add Monitoring Job'}</span>
        </button>
      </form>

      {/* Jobs Table */}
      <div className="p-6 rounded-xl border border-white/10 bg-[#191919] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-white/10 text-xs text-[#A3A3A3]">
              <th className="py-3 pr-4 font-medium">Protected Content</th>
              <th className="py-3 px-4 font-medium">Platform</th>
              <th className="py-3 px-4 font-medium">Mode</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium text-right">Checked / Matches</th>
              <th className="py-3 px-4 font-medium">Last Scan</th>
              <th className="py-3 pl-4 font-medium text-right">Controls</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10 text-sm">
            {jobs.map((job) => (
              <tr key={job.id} className="hover:bg-white/[0.02]">
                <td className="py-3.5 pr-4">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[#F5D547] shrink-0" />
                    <span className="font-medium text-white truncate max-w-[240px]">
                      {job.videoTitle}
                    </span>
                    {job.isDemo && <span className="text-[11px] font-mono text-[#F5A623]">DEMO</span>}
                  </div>
                </td>
                <td className="py-3.5 px-4 text-xs text-white whitespace-nowrap">{job.platform}</td>
                <td className="py-3.5 px-4 text-xs text-[#A3A3A3] whitespace-nowrap">
                  {job.mode} ({job.intervalHours}h)
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <StatusText status={job.status} />
                </td>
                <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                  {job.candidatesChecked} / <span className="text-[#F5D547]">{job.matchesFound}</span>
                </td>
                <td className="py-3.5 px-4 font-mono text-xs text-[#A3A3A3] whitespace-nowrap">
                  {new Date(job.lastScan).toLocaleString()}
                </td>
                <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === job.id}
                      onClick={() => handleRunNow(job)}
                      aria-label={`Run sweep now for ${job.videoTitle}`}
                      className="px-2.5 py-1.5 rounded-lg border border-white/15 hover:border-[#F5D547] text-xs text-white inline-flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${busyId === job.id ? 'animate-spin' : ''}`} />
                      <span>Run</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === job.id}
                      onClick={() => handleToggleStatus(job)}
                      aria-label={job.status === 'Paused' ? 'Resume job' : 'Pause job'}
                      className="p-1.5 rounded-lg border border-white/15 hover:border-[#F5D547] text-xs text-[#A3A3A3] hover:text-white"
                    >
                      {job.status === 'Paused' ? (
                        <Play className="w-3.5 h-3.5 text-[#25C98A]" />
                      ) : (
                        <Pause className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
