import { BrowserProvider, Contract, JsonRpcProvider, ethers } from 'ethers';
import {
  CREATORSHIELD_CONTRACT_ABI,
  DEPLOYED_CONTRACT_ADDRESS,
  POLYGON_AMOY_CONFIG,
  extractWeb3ErrorDetails,
  getExplorerAddressUrl,
  getExplorerTxUrl,
  isSha256OrBytes32,
  isValidTransactionHash,
  parseWeb3Error,
  sha256HexToBytes32,
  shortenHash,
  type BlockchainDiagnosticEntry,
  type BlockchainDiagnosticStage,
  type Web3ErrorDetails,
} from './blockchainHelpers';

export {
  CREATORSHIELD_CONTRACT_ABI,
  DEPLOYED_CONTRACT_ADDRESS,
  POLYGON_AMOY_CONFIG,
  extractWeb3ErrorDetails,
  getExplorerAddressUrl,
  getExplorerTxUrl,
  isSha256OrBytes32,
  isValidTransactionHash,
  parseWeb3Error,
  sha256HexToBytes32,
  shortenHash,
  type BlockchainDiagnosticEntry,
  type BlockchainDiagnosticStage,
  type Web3ErrorDetails,
};

export interface WalletConnectionState {
  connected: boolean;
  address: string | null;
  chainId: number | null;
  networkName: string;
  isPolygonAmoy: boolean;
}

export type BlockchainTxStage =
  | 'idle'
  | 'checking-duplicate'
  | 'awaiting-signature'
  | 'pending'
  | 'success'
  | 'failed';

export interface OnChainVerifyResponse {
  exists: boolean;
  creator: string;
  timestamp: number;
  timestampIso: string | null;
  contentHash: string;
  contractAddress: string;
}

export class BlockchainExecutionError extends Error {
  stage: BlockchainDiagnosticStage;
  diagnostics: BlockchainDiagnosticEntry[];
  details: Web3ErrorDetails;

  constructor(
    message: string,
    stage: BlockchainDiagnosticStage,
    diagnostics: BlockchainDiagnosticEntry[],
    details: Web3ErrorDetails
  ) {
    super(message);
    this.name = 'BlockchainExecutionError';
    this.stage = stage;
    this.diagnostics = diagnostics;
    this.details = details;
  }
}

declare global {
  interface Window {
    ethereum?: {
      isMetaMask?: boolean;
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
      on?: (event: string, listener: (...args: unknown[]) => void) => void;
      removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
    };
  }
}

const POLYGON_AMOY_MIN_PRIORITY_FEE_WEI = 25_000_000_000n; // 25 Gwei typical Amoy validator floor

function serializeLogDetails(details?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!details) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(details)) {
    if (typeof v === 'bigint') {
      out[k] = v.toString();
    } else {
      out[k] = v;
    }
  }
  return out;
}

function createDiagnosticLogger(onDiagnostic?: (entry: BlockchainDiagnosticEntry) => void) {
  const entries: BlockchainDiagnosticEntry[] = [];

  const log = (
    stage: BlockchainDiagnosticStage,
    status: BlockchainDiagnosticEntry['status'],
    message: string,
    details?: Record<string, unknown>
  ) => {
    const entry: BlockchainDiagnosticEntry = {
      timestamp: new Date().toISOString(),
      stage,
      status,
      message,
      details: serializeLogDetails(details),
    };
    entries.push(entry);
    onDiagnostic?.(entry);

    const prefix = `[CreatorShield Web3][${stage}]`;
    if (status === 'error') {
      console.error(prefix, message, entry.details ?? '');
    } else if (status === 'warn') {
      console.warn(prefix, message, entry.details ?? '');
    } else {
      console.info(prefix, message, entry.details ?? '');
    }
    return entry;
  };

  return { entries, log };
}

function formatGweiSafe(wei: bigint | null | undefined): string | null {
  if (wei === null || wei === undefined) return null;
  try {
    return `${ethers.formatUnits(wei, 'gwei')} Gwei`;
  } catch {
    return wei.toString();
  }
}

function tryDecodeCustomRevert(contract: Contract, err: unknown): string | null {
  const details = extractWeb3ErrorDetails(err);
  if (!details.revertData || details.revertData === '0x') return null;
  try {
    const parsed = contract.interface.parseError(details.revertData);
    if (!parsed) return null;
    const args = parsed.args?.map((a) => String(a)).join(', ') ?? '';
    return `${parsed.name}(${args})`;
  } catch {
    return null;
  }
}

export async function getCurrentWalletState(): Promise<WalletConnectionState | null> {
  if (typeof window === 'undefined' || !window.ethereum) return null;
  try {
    const accounts = (await window.ethereum.request({ method: 'eth_accounts' })) as string[];
    if (!accounts || accounts.length === 0) return null;
    const provider = new BrowserProvider(window.ethereum);
    const network = await provider.getNetwork();
    const chainId = Number(network.chainId);
    return {
      connected: true,
      address: ethers.getAddress(accounts[0]),
      chainId,
      networkName:
        chainId === POLYGON_AMOY_CONFIG.chainIdDecimal
          ? 'Polygon Amoy Testnet'
          : `Chain ID ${chainId}`,
      isPolygonAmoy: chainId === POLYGON_AMOY_CONFIG.chainIdDecimal,
    };
  } catch {
    return null;
  }
}

export function subscribeMetaMaskEvents(
  onAccountsChanged: (accounts: string[]) => void,
  onChainChanged: (chainIdHex: string) => void
): () => void {
  const eth = typeof window !== 'undefined' ? window.ethereum : undefined;
  const addListener = eth?.on?.bind(eth);
  const removeListener = eth?.removeListener?.bind(eth);
  if (!addListener) {
    return () => {};
  }
  const acctListener = (accounts: unknown) => {
    onAccountsChanged(Array.isArray(accounts) ? (accounts as string[]) : []);
  };
  const chainListener = (chainId: unknown) => {
    onChainChanged(typeof chainId === 'string' ? chainId : String(chainId ?? ''));
  };
  addListener('accountsChanged', acctListener);
  addListener('chainChanged', chainListener);

  return () => {
    removeListener?.('accountsChanged', acctListener);
    removeListener?.('chainChanged', chainListener);
  };
}

export async function connectMetaMaskWallet(
  onDiagnostic?: (entry: BlockchainDiagnosticEntry) => void
): Promise<WalletConnectionState> {
  const { log } = createDiagnosticLogger(onDiagnostic);

  if (typeof window === 'undefined' || !window.ethereum) {
    log('wallet_connection', 'error', 'MetaMask window.ethereum provider not found.');
    throw new Error(
      'MetaMask browser extension not detected. Install MetaMask to sign and verify transactions on Polygon Amoy.'
    );
  }

  try {
    log('wallet_connection', 'info', 'Requesting MetaMask accounts via eth_requestAccounts.', {
      isMetaMask: Boolean(window.ethereum.isMetaMask),
    });

    const accounts = (await window.ethereum.request({
      method: 'eth_requestAccounts',
    })) as string[];

    if (!accounts || accounts.length === 0) {
      log('wallet_connection', 'error', 'MetaMask returned an empty account list.');
      throw new Error('No MetaMask account authorized.');
    }

    const address = ethers.getAddress(accounts[0]);
    let provider = new BrowserProvider(window.ethereum);
    let network = await provider.getNetwork();
    let chainId = Number(network.chainId);

    log('wallet_connection', 'ok', 'MetaMask account authorized.', {
      address,
      initialChainId: chainId,
    });

    log('chain_verification', 'info', 'Verifying connected chain ID against Polygon Amoy (80002).', {
      detectedChainId: chainId,
      expectedChainId: POLYGON_AMOY_CONFIG.chainIdDecimal,
    });

    if (chainId !== POLYGON_AMOY_CONFIG.chainIdDecimal) {
      log('chain_verification', 'warn', 'Wallet is on wrong network; requesting switch to Polygon Amoy.', {
        detectedChainId: chainId,
      });
      await switchToPolygonAmoy();
      provider = new BrowserProvider(window.ethereum);
      network = await provider.getNetwork();
      chainId = Number(network.chainId);
    }

    const balanceWei = await provider.getBalance(address);
    log('chain_verification', 'ok', 'Chain verification complete.', {
      chainId,
      isPolygonAmoy: chainId === POLYGON_AMOY_CONFIG.chainIdDecimal,
      balancePol: ethers.formatEther(balanceWei),
    });

    return {
      connected: true,
      address,
      chainId,
      networkName:
        chainId === POLYGON_AMOY_CONFIG.chainIdDecimal
          ? 'Polygon Amoy Testnet'
          : `Chain ID ${chainId}`,
      isPolygonAmoy: chainId === POLYGON_AMOY_CONFIG.chainIdDecimal,
    };
  } catch (err: unknown) {
    const details = extractWeb3ErrorDetails(err);
    log('wallet_connection', 'error', 'MetaMask wallet connection failed.', {
      rawError: details.rawSummary,
    });
    throw new Error(parseWeb3Error(err));
  }
}

export async function switchToPolygonAmoy(): Promise<void> {
  if (typeof window === 'undefined' || !window.ethereum) {
    throw new Error('MetaMask extension not detected.');
  }

  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: POLYGON_AMOY_CONFIG.chainIdHex }],
    });
  } catch (err: unknown) {
    const errorObj = err as { code?: number };
    if (errorObj.code === 4902) {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: POLYGON_AMOY_CONFIG.chainIdHex,
            chainName: POLYGON_AMOY_CONFIG.chainName,
            nativeCurrency: POLYGON_AMOY_CONFIG.nativeCurrency,
            rpcUrls: POLYGON_AMOY_CONFIG.rpcUrls,
            blockExplorerUrls: POLYGON_AMOY_CONFIG.blockExplorerUrls,
          },
        ],
      });
    } else {
      throw new Error(parseWeb3Error(err));
    }
  }
}

async function getAmoyReadProvider(rpcUrl?: string): Promise<BrowserProvider | JsonRpcProvider> {
  if (typeof window !== 'undefined' && window.ethereum) {
    try {
      const browserProvider = new BrowserProvider(window.ethereum);
      const net = await browserProvider.getNetwork();
      if (Number(net.chainId) === POLYGON_AMOY_CONFIG.chainIdDecimal) {
        return browserProvider;
      }
    } catch {
      // Fall back to public Polygon Amoy JSON-RPC provider for read-only verification
    }
  }
  return new JsonRpcProvider(rpcUrl || POLYGON_AMOY_CONFIG.rpcUrls[0], POLYGON_AMOY_CONFIG.chainIdDecimal);
}

/**
 * Calls verifyContent(bytes32 contentHash) on the deployed Polygon Amoy contract.
 */
export async function verifyContentOnChain(
  sha256OrBytes32: string,
  contractAddress = DEPLOYED_CONTRACT_ADDRESS,
  rpcUrl?: string
): Promise<OnChainVerifyResponse> {
  const bytes32Hash = sha256HexToBytes32(sha256OrBytes32);
  try {
    const provider = await getAmoyReadProvider(rpcUrl);
    const contract = new Contract(contractAddress, CREATORSHIELD_CONTRACT_ABI, provider);
    const result = (await contract.verifyContent(bytes32Hash)) as [string, bigint, boolean];
    const [creatorRaw, timestampRaw, exists] = result;
    const tsNum = Number(timestampRaw);
    const creator =
      creatorRaw && creatorRaw !== ethers.ZeroAddress ? ethers.getAddress(creatorRaw) : ethers.ZeroAddress;

    return {
      exists: Boolean(exists),
      creator,
      timestamp: tsNum,
      timestampIso: Boolean(exists) && tsNum > 0 ? new Date(tsNum * 1000).toISOString() : null,
      contentHash: bytes32Hash,
      contractAddress,
    };
  } catch (err: unknown) {
    throw new Error(parseWeb3Error(err));
  }
}

/**
 * Connects MetaMask, enforces Polygon Amoy (Chain ID 80002), checks contract bytecode & duplicate hash on-chain,
 * logs every diagnostic stage, signs and submits registerContent(bytes32 contentHash), and waits for block confirmation.
 */
export async function anchorOnPolygonAmoyContract(params: {
  contractAddress?: string;
  sha256Hex: string;
  onStageChange?: (stage: BlockchainTxStage, detail?: { txHash?: string }) => void;
  onDiagnostic?: (entry: BlockchainDiagnosticEntry) => void;
}): Promise<{
  transactionHash: string;
  blockNumber: number;
  walletAddress: string;
  contractAddress: string;
  contentHashBytes32: string;
  timestampIso: string;
  diagnostics: BlockchainDiagnosticEntry[];
}> {
  const { entries: diagnostics, log } = createDiagnosticLogger(params.onDiagnostic);
  let activeStage: BlockchainDiagnosticStage = 'wallet_connection';

  if (typeof window === 'undefined' || !window.ethereum) {
    const msg = 'MetaMask browser extension is required to sign and register content on Polygon Amoy.';
    log('wallet_connection', 'error', msg);
    throw new BlockchainExecutionError(msg, 'wallet_connection', diagnostics, {
      rawSummary: msg,
    });
  }

  let contractAddress: string;
  try {
    contractAddress = ethers.getAddress(params.contractAddress || DEPLOYED_CONTRACT_ADDRESS);
  } catch (err: unknown) {
    const details = extractWeb3ErrorDetails(err);
    log('contract_initialization', 'error', 'Invalid smart contract address format.', {
      providedAddress: params.contractAddress,
      rawError: details.rawSummary,
    });
    throw new BlockchainExecutionError(parseWeb3Error(err), 'contract_initialization', diagnostics, details);
  }

  let contentHashBytes32: string;
  try {
    contentHashBytes32 = sha256HexToBytes32(params.sha256Hex);
  } catch (err: unknown) {
    const details = extractWeb3ErrorDetails(err);
    log('hash_conversion', 'error', 'Failed to convert SHA-256 hex digest to Solidity bytes32.', {
      rawSha256Hex: params.sha256Hex,
      rawError: details.rawSummary,
    });
    throw new BlockchainExecutionError(parseWeb3Error(err), 'hash_conversion', diagnostics, details);
  }

  try {
    // 1. Wallet connection
    activeStage = 'wallet_connection';
    log('wallet_connection', 'info', 'Initializing ethers v6 BrowserProvider from window.ethereum.', {
      isMetaMask: Boolean(window.ethereum.isMetaMask),
    });

    const accounts = (await window.ethereum.request({ method: 'eth_accounts' })) as string[];
    if (!accounts || accounts.length === 0) {
      log('wallet_connection', 'warn', 'No pre-authorized MetaMask account; requesting via eth_requestAccounts.');
      await window.ethereum.request({ method: 'eth_requestAccounts' });
    }

    let provider = new BrowserProvider(window.ethereum);
    let signer = await provider.getSigner();
    let walletAddress = ethers.getAddress(await signer.getAddress());

    // 2. Chain verification
    activeStage = 'chain_verification';
    const rawChainIdHex = (await window.ethereum.request({ method: 'eth_chainId' })) as string;
    let network = await provider.getNetwork();
    let chainId = Number(network.chainId);

    log('chain_verification', 'info', 'Checking MetaMask active network.', {
      rawChainIdHex,
      providerChainId: chainId,
      networkName: network.name,
      expectedChainId: POLYGON_AMOY_CONFIG.chainIdDecimal,
      configuredRpcFallback: POLYGON_AMOY_CONFIG.rpcUrls[0],
    });

    if (chainId !== POLYGON_AMOY_CONFIG.chainIdDecimal) {
      log('chain_verification', 'warn', 'MetaMask is not on Polygon Amoy (80002); requesting network switch.', {
        detectedChainId: chainId,
      });
      await switchToPolygonAmoy();
      provider = new BrowserProvider(window.ethereum);
      signer = await provider.getSigner();
      walletAddress = ethers.getAddress(await signer.getAddress());
      network = await provider.getNetwork();
      chainId = Number(network.chainId);

      if (chainId !== POLYGON_AMOY_CONFIG.chainIdDecimal) {
        const msg = `Wrong network (Chain ID ${chainId}). Switch MetaMask to Polygon Amoy Testnet (Chain ID 80002).`;
        log('chain_verification', 'error', msg, { chainId });
        throw new Error(msg);
      }
    }

    const balanceWei = await provider.getBalance(walletAddress);
    const pendingNonce = await provider.getTransactionCount(walletAddress, 'pending');
    log('wallet_connection', balanceWei === 0n ? 'warn' : 'ok', 'Signer wallet & POL balance verified.', {
      walletAddress,
      balanceWei: balanceWei.toString(),
      balancePol: ethers.formatEther(balanceWei),
      pendingNonce,
    });
    log('chain_verification', 'ok', 'Confirmed Polygon Amoy Testnet (Chain ID 80002).', {
      chainId,
      networkName: network.name,
    });

    // 3. Contract initialization
    activeStage = 'contract_initialization';
    const bytecode = await provider.getCode(contractAddress);
    const contract = new Contract(contractAddress, CREATORSHIELD_CONTRACT_ABI, signer);
    const registerFn = contract.interface.getFunction('registerContent');
    const verifyFn = contract.interface.getFunction('verifyContent');

    if (!bytecode || bytecode === '0x') {
      const msg = `No smart contract bytecode found at ${contractAddress} on Chain ID ${chainId}. Verify the contract address and your MetaMask RPC endpoint.`;
      log('contract_initialization', 'error', msg, {
        contractAddress,
        chainId,
        bytecode,
      });
      throw new Error(msg);
    }

    log('contract_initialization', 'ok', 'Deployed contract bytecode and ABI selectors verified.', {
      contractAddress,
      bytecodeBytes: (bytecode.length - 2) / 2,
      registerContentSignature: registerFn?.format('full') ?? 'registerContent(bytes32)',
      registerContentSelector: registerFn?.selector ?? null,
      verifyContentSelector: verifyFn?.selector ?? null,
    });

    // 4. Hash conversion & pre-check
    activeStage = 'hash_conversion';
    log('hash_conversion', 'ok', 'Converted SHA-256 digest to strict EVM bytes32.', {
      rawSha256Hex: params.sha256Hex,
      contentHashBytes32,
      byteLength: ethers.dataLength(contentHashBytes32),
    });

    params.onStageChange?.('checking-duplicate');
    log('hash_conversion', 'info', 'Calling view function verifyContent(bytes32) on Polygon Amoy.', {
      contractAddress,
      contentHashBytes32,
    });

    const [existingCreator, existingTimestamp, alreadyExists] = (await contract.verifyContent(
      contentHashBytes32
    )) as [string, bigint, boolean];

    log('hash_conversion', 'ok', 'verifyContent(bytes32) response received.', {
      exists: Boolean(alreadyExists),
      creator: existingCreator,
      timestamp: existingTimestamp.toString(),
    });

    if (alreadyExists) {
      const dupMsg = `This content hash is already registered on Polygon Amoy by ${shortenHash(existingCreator, 8, 6)}.`;
      log('hash_conversion', 'warn', dupMsg, { existingCreator });
      throw new Error(dupMsg);
    }

    // 5. Gas estimation & EIP-1559 fee inspection
    activeStage = 'gas_estimation';
    const populatedTx = await contract.registerContent.populateTransaction(contentHashBytes32);
    const feeData = await provider.getFeeData();

    log('gas_estimation', 'info', 'Populated registerContent(bytes32) calldata and fetched fee data.', {
      to: populatedTx.to,
      from: walletAddress,
      functionSelector: populatedTx.data?.slice(0, 10),
      calldataLengthBytes: populatedTx.data ? (populatedTx.data.length - 2) / 2 : 0,
      calldata: populatedTx.data,
      gasPriceGwei: formatGweiSafe(feeData.gasPrice),
      maxFeePerGasGwei: formatGweiSafe(feeData.maxFeePerGas),
      maxPriorityFeePerGasGwei: formatGweiSafe(feeData.maxPriorityFeePerGas),
    });

    if (
      feeData.maxPriorityFeePerGas !== null &&
      feeData.maxPriorityFeePerGas < POLYGON_AMOY_MIN_PRIORITY_FEE_WEI
    ) {
      log(
        'gas_estimation',
        'warn',
        'Provider maxPriorityFeePerGas is below Polygon Amoy typical 25 Gwei minimum gas tip cap — MetaMask/RPC may reject transaction before broadcast unless fee is raised.',
        {
          providerMaxPriorityFeePerGasWei: feeData.maxPriorityFeePerGas.toString(),
          providerMaxPriorityFeePerGasGwei: formatGweiSafe(feeData.maxPriorityFeePerGas),
          amoyTypicalMinTipGwei: '25 Gwei',
        }
      );
    }

    let estimatedGas: bigint;
    try {
      estimatedGas = await contract.registerContent.estimateGas(contentHashBytes32);
      const effectiveGasPrice = feeData.maxFeePerGas ?? feeData.gasPrice ?? 0n;
      const estimatedMaxCostWei = estimatedGas * effectiveGasPrice;

      log(
        'gas_estimation',
        balanceWei < estimatedMaxCostWei ? 'warn' : 'ok',
        'Gas estimation succeeded for registerContent(bytes32).',
        {
          estimatedGas: estimatedGas.toString(),
          estimatedMaxCostPol: ethers.formatEther(estimatedMaxCostWei),
          walletBalancePol: ethers.formatEther(balanceWei),
          sufficientBalanceForEstimate: balanceWei >= estimatedMaxCostWei,
        }
      );
    } catch (estErr: unknown) {
      const decodedRevert = tryDecodeCustomRevert(contract, estErr);
      const estDetails = extractWeb3ErrorDetails(estErr);
      log('gas_estimation', 'error', 'eth_estimateGas failed before MetaMask confirmation.', {
        decodedCustomError: decodedRevert,
        rawError: estDetails.rawSummary,
        code: estDetails.code,
        nestedCode: estDetails.nestedCode,
        revertData: estDetails.revertData,
      });
      if (decodedRevert) {
        throw new Error(`Contract reverted during gas estimation: ${decodedRevert}`);
      }
      throw estErr;
    }

    // 6. Transaction submission
    activeStage = 'transaction_submission';
    params.onStageChange?.('awaiting-signature');
    log('transaction_submission', 'info', 'Submitting registerContent(bytes32) to MetaMask for signature & broadcast.', {
      to: contractAddress,
      from: walletAddress,
      contentHashBytes32,
      estimatedGas: estimatedGas.toString(),
      maxFeePerGasGwei: formatGweiSafe(feeData.maxFeePerGas),
      maxPriorityFeePerGasGwei: formatGweiSafe(feeData.maxPriorityFeePerGas),
    });

    let tx: ethers.ContractTransactionResponse;
    try {
      tx = await contract.registerContent(contentHashBytes32);
      log('transaction_submission', 'ok', 'Transaction signed and accepted by MetaMask RPC.', {
        txHash: tx.hash,
        to: tx.to,
        from: tx.from,
        nonce: tx.nonce,
        gasLimit: tx.gasLimit?.toString(),
        gasPriceGwei: formatGweiSafe(tx.gasPrice),
        maxFeePerGasGwei: formatGweiSafe(tx.maxFeePerGas),
        maxPriorityFeePerGasGwei: formatGweiSafe(tx.maxPriorityFeePerGas),
        txType: tx.type,
      });
    } catch (txErr: unknown) {
      const decodedRevert = tryDecodeCustomRevert(contract, txErr);
      const txDetails = extractWeb3ErrorDetails(txErr);
      console.error('[CreatorShield Web3][transaction_submission] Raw MetaMask/ethers error object:', txErr);
      log('transaction_submission', 'error', 'MetaMask rejected or failed during transaction submission before/at broadcast.', {
        decodedCustomError: decodedRevert,
        rawError: txDetails.rawSummary,
        code: txDetails.code,
        nestedCode: txDetails.nestedCode,
        action: txDetails.action,
        nestedMessage: txDetails.nestedMessage,
        nestedDataMessage: txDetails.nestedDataMessage,
        revertData: txDetails.revertData,
      });
      throw txErr;
    }

    // 7. Receipt confirmation
    activeStage = 'receipt_confirmation';
    params.onStageChange?.('pending', { txHash: tx.hash });
    log('receipt_confirmation', 'info', 'Waiting for Polygon Amoy block confirmation via tx.wait().', {
      txHash: tx.hash,
    });

    const receipt = await tx.wait();
    if (!receipt || receipt.status !== 1) {
      const revertMsg = 'Polygon Amoy transaction reverted on-chain.';
      log('receipt_confirmation', 'error', revertMsg, {
        txHash: tx.hash,
        status: receipt?.status ?? null,
        blockNumber: receipt?.blockNumber ?? null,
      });
      throw new Error(revertMsg);
    }

    const decodedEvents: string[] = [];
    for (const rLog of receipt.logs) {
      try {
        const parsed = contract.interface.parseLog({
          topics: [...rLog.topics],
          data: rLog.data,
        });
        if (parsed) {
          decodedEvents.push(parsed.name);
        }
      } catch {
        // Ignore unrelated log entries
      }
    }

    let timestampIso = new Date().toISOString();
    try {
      const block = await provider.getBlock(receipt.blockNumber);
      if (block?.timestamp) {
        timestampIso = new Date(Number(block.timestamp) * 1000).toISOString();
      }
    } catch {
      // Keep confirmation UTC timestamp if block metadata fetch is unavailable
    }

    log('receipt_confirmation', 'ok', 'Polygon Amoy transaction confirmed in block.', {
      txHash: receipt.hash,
      blockNumber: Number(receipt.blockNumber),
      status: receipt.status,
      gasUsed: receipt.gasUsed?.toString(),
      logsCount: receipt.logs.length,
      decodedEvents,
      timestampIso,
    });

    return {
      transactionHash: receipt.hash,
      blockNumber: Number(receipt.blockNumber),
      walletAddress,
      contractAddress,
      contentHashBytes32,
      timestampIso,
      diagnostics,
    };
  } catch (err: unknown) {
    if (err instanceof BlockchainExecutionError) {
      throw err;
    }
    const details = extractWeb3ErrorDetails(err);
    const friendly = parseWeb3Error(err);
    if (!diagnostics.some((d) => d.status === 'error' && d.stage === activeStage)) {
      log(activeStage, 'error', friendly, {
        rawError: details.rawSummary,
      });
    }
    throw new BlockchainExecutionError(friendly, activeStage, diagnostics, details);
  }
}
