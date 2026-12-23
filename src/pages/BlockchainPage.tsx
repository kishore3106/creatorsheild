import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Search,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { StatusText } from '../components/StatusText';
import { api } from '../services/api';
import type { BlockchainRecord, OnChainVerificationResult } from '../types/creatorshield';
import {
  DEPLOYED_CONTRACT_ADDRESS,
  POLYGON_AMOY_CONFIG,
  getExplorerAddressUrl,
  getExplorerTxUrl,
  isSha256OrBytes32,
  sha256HexToBytes32,
  shortenHash,
  switchToPolygonAmoy,
  verifyContentOnChain,
  type WalletConnectionState,
} from '../utils/blockchain';

interface BlockchainPageProps {
  records: Array<BlockchainRecord & { videoTitle: string; creatorName: string }>;
  wallet: WalletConnectionState;
  onConnectWallet: () => void;
  contractAddress: string | null;
  polygonRpcUrl?: string;
}

export function BlockchainPage({
  records,
  wallet,
  onConnectWallet,
  contractAddress,
  polygonRpcUrl,
}: BlockchainPageProps) {
  const activeContractAddress = contractAddress || DEPLOYED_CONTRACT_ADDRESS;
  const [verifyInput, setVerifyInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<OnChainVerificationResult | null>(null);
  const [walletNotice, setWalletNotice] = useState<string | null>(null);

  const runVerification = async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;

    setVerifying(true);
    setVerifyError(null);
    setVerifyResult(null);

    try {
      // 1. Check loaded cloud/workspace records first, then backend SQLite by Registration ID, SHA-256, bytes32, or Transaction Hash
      const lower = trimmed.toLowerCase();
      const normHash = lower.startsWith('0x') ? lower : `0x${lower}`;
      const localRecord = records.find(
        (r) =>
          r.registrationId.toLowerCase() === lower ||
          r.contentHash.toLowerCase() === normHash ||
          r.transactionHash.toLowerCase() === lower
      );

      let dbRecord: (BlockchainRecord & { videoTitle?: string; creatorName?: string; sha256Hash?: string }) | null =
        localRecord ?? null;
      if (!dbRecord) {
        const dbRes = await api.verifyBlockchainRecord(trimmed);
        dbRecord = dbRes.record;
      }

      // Determine bytes32 hash to query against verifyContent(bytes32) on Polygon Amoy
      let targetBytes32: string | null = null;
      if (isSha256OrBytes32(trimmed)) {
        targetBytes32 = sha256HexToBytes32(trimmed);
      } else if (dbRecord?.sha256Hash && isSha256OrBytes32(dbRecord.sha256Hash)) {
        targetBytes32 = sha256HexToBytes32(dbRecord.sha256Hash);
      } else if (dbRecord?.contentHash && isSha256OrBytes32(dbRecord.contentHash)) {
        targetBytes32 = sha256HexToBytes32(dbRecord.contentHash);
      }

      if (!targetBytes32) {
        setVerifyError(
          'No matching database record found for that Registration ID or transaction hash. Enter a 64-character SHA-256 or 0x-prefixed bytes32 content hash to verify directly on Polygon Amoy.'
        );
        return;
      }

      // 2. Call live smart contract verifyContent(bytes32 contentHash)
      try {
        const onChain = await verifyContentOnChain(
          targetBytes32,
          dbRecord?.contractAddress || activeContractAddress,
          polygonRpcUrl
        );

        setVerifyResult({
          exists: onChain.exists,
          creator: onChain.creator,
          timestamp: onChain.timestamp,
          timestampIso: onChain.timestampIso,
          contentHash: onChain.contentHash,
          contractAddress: onChain.contractAddress,
          transactionHash: dbRecord?.transactionHash,
          blockNumber: dbRecord?.blockNumber,
          registrationId: dbRecord?.registrationId,
          videoTitle: dbRecord?.videoTitle,
          creatorName: dbRecord?.creatorName,
          isDemo: dbRecord?.isDemo,
          source: dbRecord ? 'on-chain-and-db' : 'on-chain',
        });
      } catch (rpcErr: unknown) {
        const rpcMessage =
          rpcErr instanceof Error ? rpcErr.message : 'Unable to reach Polygon Amoy RPC.';
        if (dbRecord) {
          setVerifyError(
            `Live on-chain verifyContent() call failed (${rpcMessage}). Showing stored database metadata below without claiming live on-chain verification.`
          );
          setVerifyResult({
            exists: false,
            creator: dbRecord.walletAddress,
            timestamp: Math.floor(Date.parse(dbRecord.registeredAt) / 1000) || 0,
            timestampIso: dbRecord.registeredAt,
            contentHash: targetBytes32,
            contractAddress: dbRecord.contractAddress || activeContractAddress,
            transactionHash: dbRecord.transactionHash,
            blockNumber: dbRecord.blockNumber,
            registrationId: dbRecord.registrationId,
            videoTitle: dbRecord.videoTitle,
            creatorName: dbRecord.creatorName,
            isDemo: dbRecord.isDemo,
            source: 'db-only',
          });
        } else {
          setVerifyError(rpcMessage);
        }
      }
    } catch (err: unknown) {
      setVerifyError(err instanceof Error ? err.message : 'Verification lookup failed.');
    } finally {
      setVerifying(false);
    }
  };

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    await runVerification(verifyInput);
  };

  const handleSwitchNetwork = async () => {
    setWalletNotice(null);
    try {
      await switchToPolygonAmoy();
      onConnectWallet();
    } catch (err: unknown) {
      setWalletNotice(err instanceof Error ? err.message : 'Unable to switch network.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Blockchain Verification</h2>
          <p className="text-sm text-[#A3A3A3]">
            Verify immutable content hash registrations on Polygon Amoy (Chain ID {POLYGON_AMOY_CONFIG.chainIdDecimal}) via{' '}
            <span className="font-mono text-white">verifyContent(bytes32)</span>.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {wallet.connected && !wallet.isPolygonAmoy && (
            <button
              type="button"
              onClick={handleSwitchNetwork}
              className="px-3.5 py-2 rounded-lg border border-[#F5A623]/50 text-xs font-medium text-[#F5A623] hover:bg-[#F5A623]/10"
            >
              Switch to Polygon Amoy
            </button>
          )}
          <button
            type="button"
            onClick={onConnectWallet}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] text-[#101010] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Wallet className="w-4 h-4" />
            <span>
              {wallet.connected && wallet.address
                ? `${shortenHash(wallet.address, 6, 4)} · ${wallet.networkName}`
                : 'Connect MetaMask'}
            </span>
          </button>
        </div>
      </div>

      {walletNotice && (
        <div className="p-3 rounded-lg border border-[#F5A623]/40 bg-[#F5A623]/10 text-xs text-[#F5A623]">
          {walletNotice}
        </div>
      )}

      {/* Verification Lookup Card */}
      <section className="p-6 rounded-xl border border-white/10 bg-[#191919] space-y-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-white">
            On-Chain Content Hash Verification
          </h3>
          <p className="text-xs text-[#A3A3A3]">
            Enter a 64-char SHA-256 hash, <span className="font-mono text-white">0x</span> bytes32 hash, or Registration ID (e.g.,{' '}
            <span className="font-mono text-[#F5D547]">CS-AMOY-2026-8841</span>) to query{' '}
            <span className="font-mono text-white">verifyContent(bytes32)</span>.
          </p>
        </div>

        <form onSubmit={handleVerify} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#A3A3A3] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={verifyInput}
              onChange={(e) => setVerifyInput(e.target.value)}
              placeholder="Enter SHA-256 / bytes32 hash (0x...) or Registration ID..."
              aria-label="Registration ID or SHA-256 Hash"
              className="w-full h-11 pl-10 pr-4 rounded-lg bg-[#101010] border border-white/15 text-sm font-mono text-white placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#F5D547]"
            />
          </div>
          <button
            type="submit"
            disabled={verifying || !verifyInput.trim()}
            className="h-11 px-6 rounded-lg bg-[#F5D547] hover:bg-[#E8C536] disabled:opacity-50 text-[#101010] font-semibold text-sm whitespace-nowrap inline-flex items-center justify-center gap-2"
          >
            {verifying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying...</span>
              </>
            ) : (
              <span>Verify Proof</span>
            )}
          </button>
        </form>

        {verifyError && (
          <div className="p-4 rounded-xl border border-[#F05252]/40 bg-[#F05252]/10 flex items-start gap-2.5 text-xs text-[#F05252]">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{verifyError}</span>
          </div>
        )}

        {verifyResult && (
          <div className="p-5 rounded-xl border border-white/10 bg-[#101010] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              {verifyResult.source === 'db-only' ? (
                <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#F5A623]">
                  <ShieldAlert className="w-4 h-4" />
                  <span>
                    {verifyResult.isDemo
                      ? 'Demo Record (Not Anchored On-Chain)'
                      : 'Database Record Found (Live RPC Unavailable)'}
                  </span>
                </div>
              ) : verifyResult.exists ? (
                <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#25C98A]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>On-Chain Proof Verified (exists: true)</span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#F05252]">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Hash Not Registered On-Chain (exists: false)</span>
                </div>
              )}

              <span className="text-xs font-mono text-[#F5D547]">
                {verifyResult.isDemo ? 'DEMO RECORD' : 'POLYGON AMOY · 80002'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[#A3A3A3]">Exists On-Chain:</span>{' '}
                <span className="font-mono text-white font-semibold">
                  {verifyResult.source === 'db-only' ? 'Unverified (RPC Offline)' : String(verifyResult.exists)}
                </span>
              </div>
              <div>
                <span className="text-[#A3A3A3]">Registration Timestamp:</span>{' '}
                <span className="font-mono text-white">
                  {verifyResult.timestampIso
                    ? new Date(verifyResult.timestampIso).toUTCString()
                    : 'Not registered'}
                </span>
              </div>
              {verifyResult.videoTitle && (
                <div>
                  <span className="text-[#A3A3A3]">Content Title:</span>{' '}
                  <span className="text-white font-medium">{verifyResult.videoTitle}</span>
                </div>
              )}
              {verifyResult.creatorName && (
                <div>
                  <span className="text-[#A3A3A3]">Creator Profile:</span>{' '}
                  <span className="text-white font-medium">{verifyResult.creatorName}</span>
                </div>
              )}
              <div className="sm:col-span-2 font-mono text-[#A3A3A3] break-all">
                Content Hash (bytes32): <span className="text-white">{verifyResult.contentHash}</span>
              </div>
              <div className="sm:col-span-2 font-mono text-[#A3A3A3] break-all">
                Registering Wallet:{' '}
                {verifyResult.exists || verifyResult.source === 'db-only' ? (
                  <a
                    href={getExplorerAddressUrl(verifyResult.creator)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#F5D547] hover:underline"
                  >
                    {verifyResult.creator}
                  </a>
                ) : (
                  <span className="text-white">—</span>
                )}
              </div>
              <div className="sm:col-span-2 font-mono text-[#A3A3A3] break-all">
                Contract Address:{' '}
                <a
                  href={getExplorerAddressUrl(verifyResult.contractAddress)}
                  target="_blank"
                  rel="noreferrer"
                  className="text-white hover:text-[#F5D547] hover:underline"
                >
                  {verifyResult.contractAddress}
                </a>
              </div>
              {verifyResult.transactionHash && !verifyResult.isDemo && (
                <div className="sm:col-span-2 font-mono text-[#A3A3A3] break-all">
                  Transaction Hash:{' '}
                  <a
                    href={getExplorerTxUrl(verifyResult.transactionHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#F5D547] hover:underline"
                  >
                    <span>{verifyResult.transactionHash}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Contract Metadata Strip */}
      <div className="p-5 rounded-xl border border-white/10 bg-[#191919] flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="space-y-1">
          <div className="text-[#A3A3A3]">Deployed Smart Contract (Solidity 0.8.20 · Polygon Amoy 80002)</div>
          <div className="font-mono text-white">
            registerContent(bytes32 contentHash) · verifyContent(bytes32 contentHash) · event ContentRegistered
          </div>
        </div>
        <a
          href={getExplorerAddressUrl(activeContractAddress)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 font-mono text-[#F5D547] hover:underline"
        >
          <span>{activeContractAddress}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Records Ledger */}
      <div className="p-6 rounded-xl border border-white/10 bg-[#191919] overflow-x-auto">
        <h3 className="font-display text-lg font-semibold text-white mb-4">Registration Transaction History</h3>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-white/10 text-xs text-[#A3A3A3]">
              <th className="py-3 pr-4 font-medium">Registration ID</th>
              <th className="py-3 px-4 font-medium">Content Title</th>
              <th className="py-3 px-4 font-medium">Content bytes32</th>
              <th className="py-3 px-4 font-medium">Transaction Hash</th>
              <th className="py-3 px-4 font-medium text-right">Block</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 pl-4 font-medium text-right">Verify / Explorer</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10 text-xs">
            {records.map((rec) => (
              <tr key={rec.id} className="hover:bg-white/[0.02]">
                <td className="py-3.5 pr-4 font-mono text-[#F5D547] whitespace-nowrap">
                  {rec.registrationId}
                </td>
                <td className="py-3.5 px-4 text-white font-medium max-w-[200px] truncate">
                  {rec.videoTitle}
                </td>
                <td className="py-3.5 px-4 font-mono text-[#A3A3A3] whitespace-nowrap">
                  {shortenHash(rec.contentHash, 10, 8)}
                </td>
                <td className="py-3.5 px-4 font-mono text-white whitespace-nowrap">
                  {shortenHash(rec.transactionHash, 10, 8)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono text-[#A3A3A3] tabular-nums whitespace-nowrap">
                  #{rec.blockNumber}
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <StatusText status={rec.status} />
                </td>
                <td className="py-3.5 pl-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setVerifyInput(rec.contentHash);
                        void runVerification(rec.contentHash);
                      }}
                      className="text-[#A3A3A3] hover:text-white underline"
                    >
                      Verify
                    </button>
                    {rec.isDemo ? (
                      <span className="font-mono text-[#F5A623]">DEMO</span>
                    ) : (
                      <a
                        href={getExplorerTxUrl(rec.transactionHash)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#F5D547] hover:underline"
                      >
                        <span>PolygonScan</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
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
