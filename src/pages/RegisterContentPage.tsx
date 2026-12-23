import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Fingerprint,
  Link2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  Wallet,
} from 'lucide-react';
import { api } from '../services/api';
import { saveRegisteredVideoToFirestore } from '../services/firestoreStore';
import type { AppPage, ProtectedVideo, UserProfile } from '../types/creatorshield';
import {
  BlockchainExecutionError,
  DEPLOYED_CONTRACT_ADDRESS,
  POLYGON_AMOY_CONFIG,
  anchorOnPolygonAmoyContract,
  getExplorerAddressUrl,
  getExplorerTxUrl,
  sha256HexToBytes32,
  shortenHash,
  switchToPolygonAmoy,
  type BlockchainDiagnosticEntry,
  type BlockchainTxStage,
  type WalletConnectionState,
  type Web3ErrorDetails,
} from '../utils/blockchain';
import { downloadRegistrationCertificatePdf } from '../utils/pdfReport';
import { selectSamplePresetBatch } from '../utils/samplePresets';
import {
  computeFileSha256,
  generateSampleVideoBatch,
  processVideoFileClient,
  type GeneratedSampleVideoItem,
} from '../utils/videoProcessor';

interface RegisterContentPageProps {
  user: UserProfile;
  cloudUid: string | null;
  videos: ProtectedVideo[];
  wallet: WalletConnectionState;
  contractAddress: string | null;
  preloadedRegistration?: { file: File; title?: string; category?: string } | null;
  onConsumePreloadedRegistration?: () => void;
  onConnectWallet: () => Promise<void> | void;
  onRegistered: (video: ProtectedVideo) => void;
  onNavigate: (page: AppPage) => void;
}

const PIPELINE_STEPS = [
  { id: 1, label: 'File Processing & SHA-256 -> bytes32' },
  { id: 2, label: 'Perceptual Frame Fingerprinting (dHash)' },
  { id: 3, label: 'Audio Spectral Fingerprinting' },
  { id: 4, label: 'Polygon Amoy registerContent(bytes32)' },
  { id: 5, label: 'Confirmed Ownership Certificate' },
];

export function RegisterContentPage({
  user,
  cloudUid,
  videos,
  wallet,
  contractAddress,
  preloadedRegistration,
  onConsumePreloadedRegistration,
  onConnectWallet,
  onRegistered,
  onNavigate,
}: RegisterContentPageProps) {
  const activeContractAddress = contractAddress || DEPLOYED_CONTRACT_ADDRESS;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [bytes32Preview, setBytes32Preview] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('3D Motion & VFX');
  const [publishingLinks, setPublishingLinks] = useState('');
  const [creatorName, setCreatorName] = useState(user.fullName);
  const [monitoringEnabled, setMonitoringEnabled] = useState(true);
  const [isDragging, setIsDragging] = useState(false);

  const [processing, setProcessing] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [stageMessage, setStageMessage] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [txStage, setTxStage] = useState<BlockchainTxStage>('idle');
  const [pendingTxHash, setPendingTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<Web3ErrorDetails | null>(null);
  const [diagnostics, setDiagnostics] = useState<BlockchainDiagnosticEntry[]>([]);
  const [copiedDiagnostics, setCopiedDiagnostics] = useState(false);
  const [registeredVideo, setRegisteredVideo] = useState<ProtectedVideo | null>(null);
  const [generatedSamples, setGeneratedSamples] = useState<GeneratedSampleVideoItem[]>([]);
  const [generatingSamples, setGeneratingSamples] = useState(false);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);
  const samplesRef = useRef<GeneratedSampleVideoItem[]>([]);
  samplesRef.current = generatedSamples;

  useEffect(() => {
    return () => {
      for (const item of samplesRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    if (!preloadedRegistration) return;
    const { file, title: suggestedTitle, category: suggestedCategory } = preloadedRegistration;
    if (suggestedTitle) setTitle(suggestedTitle);
    if (suggestedCategory) setCategory(suggestedCategory);
    void handleFileChosen(file);
    onConsumePreloadedRegistration?.();
  }, [preloadedRegistration, onConsumePreloadedRegistration]);

  const handleFileChosen = async (file: File) => {
    setError(null);
    setErrorDetails(null);
    setDiagnostics([]);
    setCopiedDiagnostics(false);
    setTxStage('idle');
    setPendingTxHash(null);
    setDuplicateWarning(null);
    setBytes32Preview(null);

    if (file.size > 100 * 1024 * 1024) {
      setError('File exceeds the 100 MB upload limit.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    }

    try {
      const shaHex = await computeFileSha256(file);
      const b32 = sha256HexToBytes32(shaHex);
      setBytes32Preview(b32);
      if (cloudUid) {
        const dup = videos.find(
          (v) => v.sha256Hash.toLowerCase() === shaHex.toLowerCase() && !v.isDemo
        );
        if (dup) {
          setDuplicateWarning(
            `This content hash is already registered under "${dup.title}" (${dup.registrationId}). Duplicate blockchain registrations are blocked.`
          );
        }
      } else {
        const dupCheck = await api.checkDuplicateHash(shaHex);
        if (dupCheck.duplicate && dupCheck.existingRecord) {
          setDuplicateWarning(
            `This content hash is already registered under "${dupCheck.existingRecord.title}" (${dupCheck.existingRecord.registrationId}). Duplicate blockchain registrations are blocked.`
          );
        }
      }
    } catch {
      // Non-fatal pre-check; full validation still runs on submit
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFileChosen(file);
  };

  const handleSelectSampleItem = async (item: GeneratedSampleVideoItem) => {
    setActiveSampleId(item.id);
    setTitle(item.preset.title);
    setCategory(item.preset.category);
    setDescription(item.preset.description);
    await handleFileChosen(item.file);
  };

  const handleGenerateSample = async () => {
    setError(null);
    setGeneratingSamples(true);
    try {
      const existingIds = generatedSamples.map((s) => s.preset.id);
      const { presets, cycleIndex } = selectSamplePresetBatch(existingIds, 3);
      const batch = await generateSampleVideoBatch(presets, cycleIndex);
      setGeneratedSamples((prev) => [...batch, ...prev]);
      if (batch[0]) {
        await handleSelectSampleItem(batch[0]);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to generate browser test videos.');
    } finally {
      setGeneratingSamples(false);
    }
  };

  const handleSwitchNetwork = async () => {
    setError(null);
    try {
      await switchToPolygonAmoy();
      await onConnectWallet();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to switch MetaMask network.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please select or generate a video file first.');
      return;
    }
    if (!title.trim()) {
      setError('Please enter a video title.');
      return;
    }
    if (duplicateWarning) {
      setError(duplicateWarning);
      return;
    }
    if (!wallet.connected || !wallet.address) {
      setError('Connect MetaMask on Polygon Amoy (Chain ID 80002) before registering content on-chain.');
      return;
    }
    if (!wallet.isPolygonAmoy) {
      setError('MetaMask is on the wrong network. Switch to Polygon Amoy Testnet (Chain ID 80002).');
      return;
    }

    setError(null);
    setErrorDetails(null);
    setDiagnostics([]);
    setCopiedDiagnostics(false);
    setProcessing(true);
    setTxStage('idle');
    setPendingTxHash(null);
    setCurrentStep(1);
    setProgressPct(10);
    setStageMessage('Calculating SHA-256 digest and converting to bytes32...');

    try {
      const processed = await processVideoFileClient(selectedFile, (msg, pct) => {
        setStageMessage(msg);
        setProgressPct(Math.min(70, pct));
        if (pct >= 45) setCurrentStep(2);
      });

      const contentHashBytes32 = sha256HexToBytes32(processed.sha256Hash);
      setBytes32Preview(contentHashBytes32);

      // Duplicate check before requesting MetaMask signature
      setStageMessage('Checking vault for existing SHA-256 registration...');
      if (cloudUid) {
        const dup = videos.find(
          (v) => v.sha256Hash.toLowerCase() === processed.sha256Hash.toLowerCase() && !v.isDemo
        );
        if (dup) {
          throw new Error(
            `Duplicate content blocked: "${dup.title}" (${dup.registrationId}) already registered this hash.`
          );
        }
      } else {
        const dupCheck = await api.checkDuplicateHash(processed.sha256Hash);
        if (dupCheck.duplicate && dupCheck.existingRecord) {
          throw new Error(
            `Duplicate content blocked: "${dupCheck.existingRecord.title}" (${dupCheck.existingRecord.registrationId}) already registered this hash.`
          );
        }
      }

      setCurrentStep(3);
      setProgressPct(75);
      setStageMessage('Encoding 24-band audio spectral signature...');

      setCurrentStep(4);
      setProgressPct(82);

      const chainRes = await anchorOnPolygonAmoyContract({
        contractAddress: activeContractAddress,
        sha256Hex: processed.sha256Hash,
        onDiagnostic: (entry) => {
          setDiagnostics((prev) => [...prev, entry]);
        },
        onStageChange: (stage, detail) => {
          setTxStage(stage);
          if (stage === 'checking-duplicate') {
            setStageMessage('Calling verifyContent(bytes32) on Polygon Amoy to prevent duplicates...');
          } else if (stage === 'awaiting-signature') {
            setStageMessage('Awaiting MetaMask signature for registerContent(bytes32)...');
            setProgressPct(86);
          } else if (stage === 'pending') {
            setPendingTxHash(detail?.txHash ?? null);
            setStageMessage('Transaction submitted — waiting for Polygon Amoy confirmation...');
            setProgressPct(92);
          }
        },
      });

      setCurrentStep(5);
      setProgressPct(96);
      setStageMessage('Saving confirmed blockchain proof and issuing certificate...');

      if (cloudUid) {
        const videoId = `vid_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
        const regId = `CS-AMOY-2026-${Math.floor(1000 + Math.random() * 8999)}`;
        const parsedLinks = publishingLinks
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

        const cloudVideo: ProtectedVideo = {
          id: videoId,
          userId: cloudUid,
          registrationId: regId,
          title: title.trim(),
          description: description.trim(),
          category,
          publishingLinks: parsedLinks,
          creatorName: creatorName.trim() || user.fullName,
          originalFileUrl: '',
          thumbnailUrl: processed.previewThumbnailDataUrl,
          sha256Hash: processed.sha256Hash,
          durationSec: processed.durationSec,
          resolution: processed.resolution,
          fileSizeBytes: selectedFile.size,
          registrationStatus: 'Protected',
          monitoringEnabled,
          isDemo: false,
          createdAt: chainRes.timestampIso,
          fingerprint: {
            id: `fp_${videoId}`,
            videoId,
            perceptualHashes: processed.perceptualHashes,
            audioFingerprint: processed.audioFingerprint,
            frameTimestamps: processed.frameTimestamps,
            createdAt: chainRes.timestampIso,
          },
          blockchainRecord: {
            id: `bc_${videoId}`,
            videoId,
            registrationId: regId,
            contentHash: contentHashBytes32,
            walletAddress: chainRes.walletAddress,
            contractAddress: chainRes.contractAddress,
            transactionHash: chainRes.transactionHash,
            blockNumber: chainRes.blockNumber,
            network: 'Polygon Amoy Testnet',
            status: 'Confirmed',
            isDemo: false,
            registeredAt: chainRes.timestampIso,
          },
        };

        const savedCloudVideo = await saveRegisteredVideoToFirestore(cloudUid, cloudVideo);
        setTxStage('success');
        setProgressPct(100);
        setStageMessage('Confirmed on Polygon Amoy Testnet & saved to Cloud Firestore.');
        setRegisteredVideo(savedCloudVideo);
        onRegistered(savedCloudVideo);
      } else {
        const formData = new FormData();
        formData.append('videoFile', selectedFile);
        formData.append('title', title.trim());
        formData.append('description', description.trim());
        formData.append('category', category);
        formData.append('publishingLinks', publishingLinks);
        formData.append('creatorName', creatorName.trim() || user.fullName);
        formData.append('sha256Hash', processed.sha256Hash);
        formData.append('durationSec', String(processed.durationSec));
        formData.append('resolution', processed.resolution);
        formData.append('perceptualHashes', JSON.stringify(processed.perceptualHashes));
        formData.append('audioFingerprint', JSON.stringify(processed.audioFingerprint));
        formData.append('frameTimestamps', JSON.stringify(processed.frameTimestamps));
        formData.append('thumbnailDataUrl', processed.previewThumbnailDataUrl);
        formData.append('walletAddress', chainRes.walletAddress);
        formData.append('contractAddress', chainRes.contractAddress);
        formData.append('transactionHash', chainRes.transactionHash);
        formData.append('blockNumber', String(chainRes.blockNumber));
        formData.append('onChainTimestamp', chainRes.timestampIso);
        formData.append('monitoringEnabled', String(monitoringEnabled));

        const res = await api.registerVideo(formData);
        setTxStage('success');
        setProgressPct(100);
        setStageMessage('Confirmed on Polygon Amoy Testnet.');
        setRegisteredVideo(res.video);
        onRegistered(res.video);
      }
    } catch (err: unknown) {
      setTxStage('failed');
      setStageMessage('Transaction did not complete.');
      if (err instanceof BlockchainExecutionError) {
        setError(err.message);
        setErrorDetails(err.details);
        setDiagnostics(err.diagnostics);
      } else {
        setError(err instanceof Error ? err.message : 'Blockchain registration failed.');
      }
    } finally {
      setProcessing(false);
    }
  };

  if (registeredVideo) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="p-8 rounded-2xl border border-[#25C98A]/50 bg-[#191919] space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#25C98A]">
                <CheckCircle2 className="w-4 h-4" />
                <span>Polygon Amoy Transaction Confirmed</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                Digital Ownership Certificate
              </h2>
              <p className="text-sm text-[#A3A3A3]">
                Your video remained off-chain while its SHA-256 bytes32 proof was confirmed on Polygon Amoy.
              </p>
            </div>
            <span className="font-mono text-xs text-[#F5D547] shrink-0">
              {registeredVideo.registrationId}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-5 rounded-xl bg-[#101010] border border-white/10 text-xs">
            <div>
              <div className="text-[#A3A3A3]">Creator Name</div>
              <div className="text-white font-medium mt-1">{registeredVideo.creatorName}</div>
            </div>
            <div>
              <div className="text-[#A3A3A3]">Content Title</div>
              <div className="text-white font-medium mt-1">{registeredVideo.title}</div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-[#A3A3A3]">SHA-256 Content Hash (bytes32)</div>
              <div className="font-mono text-[#F5D547] break-all mt-1">
                {registeredVideo.blockchainRecord?.contentHash || `0x${registeredVideo.sha256Hash}`}
              </div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-[#A3A3A3]">Registering Wallet Address</div>
              <div className="font-mono text-white break-all mt-1">
                {registeredVideo.blockchainRecord?.walletAddress}
              </div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-[#A3A3A3]">Smart Contract Address</div>
              <div className="font-mono text-white break-all mt-1">
                {registeredVideo.blockchainRecord?.contractAddress || activeContractAddress}
              </div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-[#A3A3A3]">Blockchain Transaction Hash</div>
              <div className="font-mono text-white break-all mt-1">
                {registeredVideo.blockchainRecord?.transactionHash}
              </div>
            </div>
            <div>
              <div className="text-[#A3A3A3]">Network & Block</div>
              <div className="text-white mt-1">
                {registeredVideo.blockchainRecord?.network} · Block #{registeredVideo.blockchainRecord?.blockNumber}
              </div>
            </div>
            <div>
              <div className="text-[#A3A3A3]">Confirmed UTC Timestamp</div>
              <div className="font-mono text-white mt-1">
                {new Date(
                  registeredVideo.blockchainRecord?.registeredAt || registeredVideo.createdAt
                ).toUTCString()}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => downloadRegistrationCertificatePdf(registeredVideo)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] font-semibold text-sm transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download Certificate PDF</span>
              </button>
              {registeredVideo.blockchainRecord && !registeredVideo.blockchainRecord.isDemo && (
                <a
                  href={getExplorerTxUrl(registeredVideo.blockchainRecord.transactionHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#F5D547]/50 hover:border-[#F5D547] text-sm font-medium text-[#F5D547] transition-colors"
                >
                  <span>View on PolygonScan</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => onNavigate('scanner')}
                className="px-4 py-2.5 rounded-lg border border-white/15 hover:border-[#F5D547] text-sm font-medium text-white transition-colors"
              >
                Scan Platforms Now
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setRegisteredVideo(null);
                setSelectedFile(null);
                setPreviewUrl(null);
                setBytes32Preview(null);
                setDuplicateWarning(null);
                setTxStage('idle');
                setPendingTxHash(null);
                setProgressPct(0);
                setCurrentStep(0);
                setStageMessage('');
                setTitle('');
                setDescription('');
              }}
              className="text-xs text-[#A3A3A3] hover:text-white underline"
            >
              Register Another Video
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">Register New Content</h2>
        <p className="text-sm text-[#A3A3A3]">
          Calculate your video&apos;s SHA-256 bytes32 hash, extract perceptual fingerprints, and confirm registration on Polygon Amoy.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-[#F05252]/50 bg-[#F05252]/10 text-sm text-[#F05252] space-y-3"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1 flex-1 min-w-0">
              <div className="font-semibold">Blockchain Transaction Failed</div>
              <div className="text-xs text-[#F05252]/90 break-words">{error}</div>
              {errorDetails?.rawSummary && (
                <div className="text-[11px] font-mono text-white/80 bg-[#101010] border border-white/10 rounded-lg p-2.5 mt-2 break-all">
                  {errorDetails.rawSummary}
                </div>
              )}
            </div>
          </div>

          {diagnostics.length > 0 && (
            <details className="rounded-lg border border-white/10 bg-[#101010] p-3 text-xs text-white">
              <summary className="cursor-pointer font-medium text-[#F5D547] flex items-center justify-between gap-2">
                <span>Web3 Stage Diagnostic Trace ({diagnostics.length} events)</span>
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.preventDefault();
                    const payload = JSON.stringify({ error, errorDetails, diagnostics }, null, 2);
                    void navigator.clipboard?.writeText(payload).then(() => {
                      setCopiedDiagnostics(true);
                      window.setTimeout(() => setCopiedDiagnostics(false), 2000);
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/15 text-[11px] text-white hover:border-[#F5D547]"
                >
                  {copiedDiagnostics ? <Check className="w-3 h-3 text-[#25C98A]" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedDiagnostics ? 'Copied' : 'Copy Log'}</span>
                </button>
              </summary>
              <div className="mt-3 space-y-2 max-h-64 overflow-y-auto font-mono text-[11px]">
                {diagnostics.map((entry, idx) => (
                  <div
                    key={`${entry.timestamp}-${idx}`}
                    className="p-2 rounded border border-white/10 bg-[#161616] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={
                          entry.status === 'error'
                            ? 'text-[#F05252]'
                            : entry.status === 'warn'
                              ? 'text-[#F5A623]'
                              : entry.status === 'ok'
                                ? 'text-[#25C98A]'
                                : 'text-[#A3A3A3]'
                        }
                      >
                        [{entry.status.toUpperCase()}] {entry.stage}
                      </span>
                      <span className="text-[#A3A3A3]">{entry.timestamp.slice(11, 23)}</span>
                    </div>
                    <div className="text-white">{entry.message}</div>
                    {entry.details && (
                      <pre className="text-[10px] text-[#A3A3A3] whitespace-pre-wrap break-all">
                        {JSON.stringify(entry.details, null, 2)}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}

      {duplicateWarning && !error && (
        <div className="p-4 rounded-xl border border-[#F5A623]/50 bg-[#F5A623]/10 text-sm text-[#F5A623] flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="text-xs">{duplicateWarning}</div>
        </div>
      )}

      {(txStage === 'checking-duplicate' || txStage === 'awaiting-signature' || txStage === 'pending') && (
        <div className="p-4 rounded-xl border border-[#F5D547]/50 bg-[#F5D547]/10 text-sm text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-[#F5D547] animate-spin shrink-0" />
            <div>
              <div className="font-semibold text-[#F5D547]">
                {txStage === 'checking-duplicate'
                  ? 'Checking On-Chain Registry...'
                  : txStage === 'awaiting-signature'
                    ? 'Transaction Pending Signature in MetaMask'
                    : 'Transaction Pending Confirmation on Polygon Amoy'}
              </div>
              <div className="text-xs text-[#A3A3A3]">{stageMessage}</div>
            </div>
          </div>
          {pendingTxHash && (
            <a
              href={getExplorerTxUrl(pendingTxHash)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-mono text-[#F5D547] hover:underline shrink-0"
            >
              <span>{shortenHash(pendingTxHash, 10, 8)}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Upload & Preview */}
        <div className="lg:col-span-5 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`p-6 rounded-xl border-2 border-dashed transition-colors text-center space-y-4 ${
              isDragging
                ? 'border-[#F5D547] bg-[#F5D547]/5'
                : 'border-white/15 bg-[#191919] hover:border-white/30'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFileChosen(file);
              }}
            />

            {previewUrl ? (
              <div className="space-y-3 text-left">
                <video
                  src={previewUrl}
                  controls
                  className="w-full rounded-lg border border-white/10 bg-black aspect-video"
                />
                <div className="flex items-center justify-between text-xs text-[#A3A3A3]">
                  <span className="truncate font-mono text-white">{selectedFile?.name}</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-[#F5D547] hover:underline shrink-0 ml-2"
                  >
                    Replace file
                  </button>
                </div>
                {bytes32Preview && (
                  <div className="p-2.5 rounded-lg bg-[#101010] border border-white/10 text-[11px]">
                    <div className="text-[#A3A3A3]">Calculated bytes32 SHA-256</div>
                    <div className="font-mono text-[#F5D547] break-all mt-0.5">{bytes32Preview}</div>
                  </div>
                )}
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={generatingSamples}
                    onClick={handleGenerateSample}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#101010] hover:border-[#F5D547] disabled:opacity-50 text-xs font-medium text-white transition-colors"
                  >
                    {generatingSamples ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 text-[#F5D547] animate-spin" />
                        <span>Rendering 3s Videos...</span>
                      </>
                    ) : (
                      <>
                        <Film className="w-3.5 h-3.5 text-[#F5D547]" />
                        <span>
                          {generatedSamples.length > 0
                            ? 'Load More Sample Videos (3s)'
                            : 'Generate Sample Video (3s)'}
                        </span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('studio')}
                    className="text-[11px] text-[#A3A3A3] hover:text-[#F5D547] underline"
                  >
                    Open Media Studio
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="w-12 h-12 rounded-xl bg-[#101010] border border-white/10 flex items-center justify-center mx-auto">
                  <UploadCloud className="w-6 h-6 text-[#F5D547]" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium text-white">Drag &amp; drop original video here</p>
                  <p className="text-xs text-[#A3A3A3]">MP4, MOV, or WebM up to 100 MB</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-xs font-semibold transition-colors"
                  >
                    Choose Video File
                  </button>
                  <button
                    type="button"
                    disabled={generatingSamples}
                    onClick={handleGenerateSample}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-white/15 bg-[#101010] hover:border-[#F5D547] disabled:opacity-50 text-xs font-medium text-white transition-colors"
                  >
                    {generatingSamples ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 text-[#F5D547] animate-spin" />
                        <span>Generating 3s Samples...</span>
                      </>
                    ) : (
                      <>
                        <Film className="w-3.5 h-3.5 text-[#F5D547]" />
                        <span>Generate Sample Video</span>
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Multi-Video 3-Second Generated Sample Gallery */}
          {generatedSamples.length > 0 && (
            <div className="p-4 rounded-xl border border-white/10 bg-[#191919] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-white">
                    Generated Sample Videos ({generatedSamples.length})
                  </h3>
                  <p className="text-[11px] text-[#A3A3A3]">
                    3-second WebM clips with unique SHA-256 &amp; perceptual frames.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={generatingSamples}
                  onClick={handleGenerateSample}
                  className="px-3 py-1.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] disabled:opacity-50 text-[#101010] text-xs font-semibold shrink-0"
                >
                  {generatingSamples ? 'Loading...' : '+ Load More (3)'}
                </button>
              </div>

              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {generatedSamples.map((item) => {
                  const isActive = activeSampleId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-lg border flex items-center gap-3 transition-colors ${
                        isActive
                          ? 'border-[#F5D547] bg-[#F5D547]/5'
                          : 'border-white/10 bg-[#101010]'
                      }`}
                    >
                      <video
                        src={item.previewUrl}
                        muted
                        loop
                        autoPlay
                        playsInline
                        className="w-24 h-14 rounded bg-black object-cover shrink-0 border border-white/10"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white truncate">
                          {item.preset.title}
                        </div>
                        <div className="text-[11px] font-mono text-[#F5D547] mt-0.5">
                          {item.durationSec}.0s · {(item.file.size / 1024).toFixed(0)} KB
                        </div>
                        <div className="text-[10px] font-mono text-[#A3A3A3] truncate">
                          {item.sha256Preview.slice(0, 18)}...
                        </div>
                      </div>
                      <div className="flex flex-col gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleSelectSampleItem(item)}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                            isActive
                              ? 'bg-[#F5D547] text-[#101010]'
                              : 'border border-white/15 text-white hover:border-[#F5D547]'
                          }`}
                        >
                          {isActive ? 'Selected' : 'Use Clip'}
                        </button>
                        <a
                          href={item.previewUrl}
                          download={item.file.name}
                          className="px-2.5 py-1 rounded border border-white/10 text-[10px] text-[#A3A3A3] hover:text-white text-center"
                        >
                          Save
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pipeline Progress Card */}
          <div className="p-5 rounded-xl border border-white/10 bg-[#191919] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-white">5-Step Fingerprint & On-Chain Pipeline</h3>
              <span className="font-mono text-xs text-[#F5D547] tabular-nums">{progressPct}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#101010] overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  txStage === 'failed' ? 'bg-[#F05252]' : 'bg-[#F5D547]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="space-y-2.5">
              {PIPELINE_STEPS.map((step) => {
                const done = currentStep > step.id || (!processing && progressPct === 100);
                const active = processing && currentStep === step.id;
                return (
                  <div key={step.id} className="flex items-center gap-2.5 text-xs">
                    {done ? (
                      <CheckCircle2 className="w-4 h-4 text-[#25C98A] shrink-0" />
                    ) : active ? (
                      <Loader2 className="w-4 h-4 text-[#F5D547] animate-spin shrink-0" />
                    ) : (
                      <span className="w-4 h-4 rounded-full border border-white/20 text-[10px] flex items-center justify-center text-[#A3A3A3] shrink-0 font-mono">
                        {step.id}
                      </span>
                    )}
                    <span className={done || active ? 'text-white' : 'text-[#A3A3A3]'}>{step.label}</span>
                  </div>
                );
              })}
            </div>
            {stageMessage && (
              <p
                className={`text-xs font-mono ${
                  txStage === 'failed' ? 'text-[#F05252]' : 'text-[#F5D547]'
                }`}
              >
                {stageMessage}
              </p>
            )}
          </div>
        </div>

        {/* Right: Metadata & Blockchain Options */}
        <div className="lg:col-span-7 p-6 rounded-xl border border-white/10 bg-[#191919] space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="reg-title" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Video Title
              </label>
              <input
                id="reg-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Kinetic Synthwave Master Reel 4K"
                className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="reg-desc" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Description
              </label>
              <textarea
                id="reg-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe original production context, edits, or licensing terms..."
                className="w-full p-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
              />
            </div>

            <div>
              <label htmlFor="reg-cat" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Content Category
              </label>
              <select
                id="reg-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
              >
                <option value="3D Motion & VFX">3D Motion & VFX</option>
                <option value="Tech & Documentary">Tech & Documentary</option>
                <option value="Audio Visual">Audio Visual</option>
                <option value="Cinematography">Cinematography</option>
                <option value="Short-Form Social">Short-Form Social</option>
              </select>
            </div>

            <div>
              <label htmlFor="reg-creator" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Creator / Rights Holder
              </label>
              <input
                id="reg-creator"
                type="text"
                value={creatorName}
                onChange={(e) => setCreatorName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="reg-links" className="block text-xs font-medium text-[#A3A3A3] mb-1.5">
                Original Publishing URLs (comma-separated)
              </label>
              <input
                id="reg-links"
                type="text"
                value={publishingLinks}
                onChange={(e) => setPublishingLinks(e.target.value)}
                placeholder="https://youtube.com/@channel/video, https://instagram.com/reel/..."
                className="w-full h-10 px-3 rounded-lg bg-[#101010] border border-white/15 text-sm text-white focus:outline-none focus:border-[#F5D547]"
              />
            </div>
          </div>

          {/* Live Polygon Amoy Contract Connection Panel */}
          <div className="p-4 rounded-xl bg-[#101010] border border-white/10 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-medium text-white">
                <Link2 className="w-4 h-4 text-[#F5D547]" />
                <span>Polygon Amoy Smart Contract (Chain ID {POLYGON_AMOY_CONFIG.chainIdDecimal})</span>
              </span>
              <a
                href={getExplorerAddressUrl(activeContractAddress)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono text-[#F5D547] hover:underline"
              >
                <span>{shortenHash(activeContractAddress, 8, 6)}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
              {!wallet.connected || !wallet.address ? (
                <>
                  <span className="text-[#F5A623]">
                    MetaMask wallet required to sign <span className="font-mono">registerContent(bytes32)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void onConnectWallet()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] font-semibold"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Connect MetaMask</span>
                  </button>
                </>
              ) : !wallet.isPolygonAmoy ? (
                <>
                  <span className="text-[#F05252]">
                    Wrong network ({wallet.networkName}). Must switch to Polygon Amoy (80002).
                  </span>
                  <button
                    type="button"
                    onClick={handleSwitchNetwork}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F5A623] text-[#F5A623] hover:bg-[#F5A623]/10 font-semibold"
                  >
                    <span>Switch to Polygon Amoy</span>
                  </button>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 text-[#25C98A]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      Ready: <span className="font-mono">{shortenHash(wallet.address, 6, 4)}</span> · Polygon Amoy (80002)
                    </span>
                  </span>
                  <span className="font-mono text-[#A3A3A3]">registerContent(bytes32)</span>
                </>
              )}
            </div>

            <p className="text-[#A3A3A3]">
              Only the SHA-256 bytes32 hash is written on-chain. Raw video files stay off-chain in isolated server storage.
            </p>
          </div>

          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={monitoringEnabled}
              onChange={(e) => setMonitoringEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#F5D547]"
            />
            <span className="text-sm text-white">
              Enable recurring cross-platform monitoring after registration
            </span>
          </label>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-white/10">
            <div className="flex items-center gap-2 text-xs text-[#A3A3A3]">
              <Fingerprint className="w-4 h-4 text-[#F5D547]" />
              <span>Real SHA-256 bytes32 + MetaMask Polygon Amoy proof</span>
            </div>
            <button
              type="submit"
              disabled={processing || !selectedFile || Boolean(duplicateWarning)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] disabled:opacity-50 text-[#101010] font-semibold text-sm transition-colors whitespace-nowrap"
            >
              {processing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {txStage === 'awaiting-signature'
                      ? 'Confirm in MetaMask...'
                      : txStage === 'pending'
                        ? 'Confirming On-Chain...'
                        : 'Processing Pipeline...'}
                  </span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Sign & Register On-Chain</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
