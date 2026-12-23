import creatorShieldAbi from '../contracts/CreatorShieldRegistry.abi.json' with { type: 'json' };

export const DEPLOYED_CONTRACT_ADDRESS = '0x39ED559626BD40746F85097cc842Ef36CC53f2fe';

export const POLYGON_AMOY_CONFIG = {
  chainIdHex: '0x13882', // 80002
  chainIdDecimal: 80002,
  chainName: 'Polygon Amoy Testnet',
  nativeCurrency: {
    name: 'POL',
    symbol: 'POL',
    decimals: 18,
  },
  rpcUrls: ['https://rpc-amoy.polygon.technology/'],
  blockExplorerUrls: ['https://amoy.polygonscan.com'],
};

export const CREATORSHIELD_CONTRACT_ABI = creatorShieldAbi;

/**
 * Converts a 64-character SHA-256 hex digest (with or without 0x prefix)
 * into a strict EVM bytes32 hex string (`0x` + 64 lowercase hex chars).
 */
export function sha256HexToBytes32(sha256Hex: string): string {
  const cleaned = sha256Hex.trim().replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(cleaned)) {
    throw new Error('Invalid SHA-256 hash: expected exactly 64 hexadecimal characters.');
  }
  if (/^0{64}$/.test(cleaned)) {
    throw new Error('Invalid content hash: zero bytes32 hash is not allowed.');
  }
  return `0x${cleaned}`;
}

export function isSha256OrBytes32(value: string): boolean {
  const cleaned = value.trim().replace(/^0x/i, '');
  return /^[0-9a-fA-F]{64}$/.test(cleaned);
}

export function isValidTransactionHash(txHash: string): boolean {
  return /^0x[0-9a-fA-F]{64}$/.test(txHash.trim());
}

export function getExplorerTxUrl(txHash: string): string {
  return `${POLYGON_AMOY_CONFIG.blockExplorerUrls[0]}/tx/${txHash}`;
}

export function getExplorerAddressUrl(address: string): string {
  return `${POLYGON_AMOY_CONFIG.blockExplorerUrls[0]}/address/${address}`;
}

export function shortenHash(hash: string, prefix = 10, suffix = 8): string {
  if (!hash) return '';
  if (hash.length <= prefix + suffix + 3) return hash;
  return `${hash.slice(0, prefix)}...${hash.slice(-suffix)}`;
}

export type BlockchainDiagnosticStage =
  | 'wallet_connection'
  | 'chain_verification'
  | 'contract_initialization'
  | 'hash_conversion'
  | 'gas_estimation'
  | 'transaction_submission'
  | 'receipt_confirmation';

export interface BlockchainDiagnosticEntry {
  timestamp: string;
  stage: BlockchainDiagnosticStage;
  status: 'info' | 'ok' | 'warn' | 'error';
  message: string;
  details?: Record<string, unknown>;
}

export interface Web3ErrorDetails {
  code?: string | number;
  nestedCode?: string | number;
  action?: string;
  reason?: string;
  shortMessage?: string;
  message?: string;
  nestedMessage?: string;
  nestedDataMessage?: string;
  revertData?: string;
  rawSummary: string;
}

function asRecord(val: unknown): Record<string, unknown> | undefined {
  return val && typeof val === 'object' ? (val as Record<string, unknown>) : undefined;
}

function pickString(val: unknown): string | undefined {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;
}

function pickCode(val: unknown): string | number | undefined {
  return typeof val === 'string' || typeof val === 'number' ? val : undefined;
}

/**
 * Extracts raw ethers.js, MetaMask EIP-1193, and JSON-RPC error metadata without swallowing nested causes.
 */
export function extractWeb3ErrorDetails(err: unknown): Web3ErrorDetails {
  const errObj = asRecord(err);
  const infoObj = asRecord(errObj?.info);
  const infoErrorObj = asRecord(infoObj?.error);
  const infoErrorDataObj = asRecord(infoErrorObj?.data);
  const nestedErrorObj = asRecord(errObj?.error);
  const nestedErrorDataObj = asRecord(nestedErrorObj?.data);
  const causeObj = asRecord(errObj?.cause);

  const code = pickCode(errObj?.code);
  const nestedCode =
    pickCode(infoErrorObj?.code) ??
    pickCode(nestedErrorObj?.code) ??
    pickCode(causeObj?.code);
  const action = pickString(errObj?.action);
  const reason = pickString(errObj?.reason);
  const shortMessage = pickString(errObj?.shortMessage);
  const message =
    err instanceof Error ? pickString(err.message) : pickString(errObj?.message);
  const nestedMessage =
    pickString(infoErrorObj?.message) ??
    pickString(nestedErrorObj?.message) ??
    pickString(causeObj?.message);
  const nestedDataMessage =
    pickString(infoErrorDataObj?.message) ??
    pickString(nestedErrorDataObj?.message) ??
    pickString(asRecord(errObj?.data)?.message);
  const revertData =
    pickString(errObj?.data) ??
    pickString(infoErrorObj?.data) ??
    pickString(nestedErrorObj?.data);

  const parts: string[] = [];
  if (code !== undefined) parts.push(`code=${String(code)}`);
  if (nestedCode !== undefined && nestedCode !== code) {
    parts.push(`rpcCode=${String(nestedCode)}`);
  }
  if (action) parts.push(`action=${action}`);
  if (reason) parts.push(`reason=${reason}`);
  if (nestedDataMessage) parts.push(`rpcData=${nestedDataMessage}`);
  if (nestedMessage && nestedMessage !== message) {
    parts.push(`rpcMessage=${nestedMessage}`);
  }
  if (shortMessage) {
    parts.push(`shortMessage=${shortMessage}`);
  } else if (message) {
    parts.push(`message=${message}`);
  }
  if (revertData && revertData !== '0x') {
    parts.push(`data=${revertData}`);
  }

  return {
    code,
    nestedCode,
    action,
    reason,
    shortMessage,
    message,
    nestedMessage,
    nestedDataMessage,
    revertData,
    rawSummary: parts.join(' | ') || 'Unknown Web3 error',
  };
}

/**
 * Translates ethers.js / MetaMask / Polygon Amoy RPC errors into clear, actionable messages
 * while preserving underlying RPC/revert causes so failures are never masked.
 */
export function parseWeb3Error(err: unknown): string {
  if (!err) return 'Unknown blockchain transaction error.';

  const details = extractWeb3ErrorDetails(err);
  const effectiveCode = details.code ?? details.nestedCode;
  const combined = [
    details.reason,
    details.nestedDataMessage,
    details.nestedMessage,
    details.shortMessage,
    details.message,
  ]
    .filter(Boolean)
    .join(' | ');
  const lower = combined.toLowerCase();

  if (
    effectiveCode === 4001 ||
    effectiveCode === 'ACTION_REJECTED' ||
    lower.includes('user rejected') ||
    lower.includes('user denied')
  ) {
    return 'MetaMask request was rejected by the user. No transaction was submitted.';
  }

  if (effectiveCode === -32002 || lower.includes('already pending')) {
    return 'A MetaMask approval prompt is already pending. Open MetaMask to complete or cancel it.';
  }

  if (
    effectiveCode === 'INSUFFICIENT_FUNDS' ||
    lower.includes('insufficient funds') ||
    lower.includes('insufficient balance')
  ) {
    return 'Insufficient POL on Polygon Amoy to cover gas fees. Fund your wallet with testnet POL and retry.';
  }

  if (
    lower.includes('gas tip cap') ||
    lower.includes('transaction underpriced') ||
    lower.includes('replacement transaction underpriced') ||
    lower.includes('max priority fee per gas higher than max fee per gas') ||
    lower.includes('fee cap less than block base fee')
  ) {
    const specific = details.nestedDataMessage || details.nestedMessage || details.shortMessage || details.message;
    return `Polygon Amoy gas fee validation failed before broadcast (${specific}). Polygon Amoy typically requires at least 25 Gwei maxPriorityFeePerGas.`;
  }

  if (
    lower.includes('hashalreadyregistered') ||
    lower.includes('already registered') ||
    lower.includes('duplicate')
  ) {
    return 'This content SHA-256 hash is already registered on the Polygon Amoy smart contract.';
  }

  if (lower.includes('invalidcontenthash')) {
    return 'Smart contract rejected the content hash (InvalidContentHash: zero bytes32 is not allowed).';
  }

  if (
    lower.includes('wrong network') ||
    lower.includes('chain id') ||
    lower.includes('80002') ||
    lower.includes('unrecognized chain') ||
    lower.includes('network changed')
  ) {
    return 'Wrong network detected. Please switch MetaMask to Polygon Amoy Testnet (Chain ID 80002).';
  }

  if (effectiveCode === 'CALL_EXCEPTION') {
    const detail =
      details.reason ||
      details.nestedDataMessage ||
      details.nestedMessage ||
      details.shortMessage ||
      details.message ||
      'execution reverted';
    return `Smart contract call failed${details.action ? ` during ${details.action}` : ''}: ${detail}${
      details.revertData && details.revertData !== '0x' ? ` [data: ${details.revertData}]` : ''
    }`;
  }

  if (
    effectiveCode === 'NETWORK_ERROR' ||
    effectiveCode === 'SERVER_ERROR' ||
    effectiveCode === 'TIMEOUT' ||
    details.nestedCode === -32603 ||
    effectiveCode === -32603 ||
    lower.includes('could not coalesce') ||
    lower.includes('failed to fetch') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('rpc')
  ) {
    const underlying =
      details.nestedDataMessage ||
      details.nestedMessage ||
      details.reason ||
      details.shortMessage ||
      details.message;
    return underlying
      ? `Polygon Amoy RPC connection error (${underlying}). Check your MetaMask Polygon Amoy RPC settings and POL balance.`
      : 'Polygon Amoy RPC connection error. Check your internet connection or MetaMask RPC settings and try again.';
  }

  if (details.reason) return details.reason;
  if (details.nestedDataMessage) return details.nestedDataMessage;
  if (details.nestedMessage) return details.nestedMessage;
  if (details.shortMessage) return details.shortMessage;
  if (details.message) return details.message;
  return 'Blockchain transaction failed.';
}

