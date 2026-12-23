import assert from 'node:assert/strict';
import test from 'node:test';
import { Interface } from 'ethers';
import {
  CREATORSHIELD_CONTRACT_ABI,
  DEPLOYED_CONTRACT_ADDRESS,
  extractWeb3ErrorDetails,
  isValidTransactionHash,
  parseWeb3Error,
  sha256HexToBytes32,
} from './blockchainHelpers';

test('sha256HexToBytes32 normalizes 64-char SHA-256 hex into bytes32 and rejects invalid input', () => {
  const raw = '9F86D081884C7D659A2FEAA0C55AD015A3BF4F1B2B0B822CD15D6C15B0F00A08';
  assert.equal(
    sha256HexToBytes32(raw),
    '0x9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'
  );
  assert.equal(
    sha256HexToBytes32(`0x${raw}`),
    '0x9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08'
  );
  assert.throws(() => sha256HexToBytes32('1234'), /Invalid SHA-256 hash/);
  assert.throws(() => sha256HexToBytes32('0'.repeat(64)), /zero bytes32/);
});

test('CREATORSHIELD_CONTRACT_ABI matches deployed Solidity 0.8.20 signatures and selectors', () => {
  assert.equal(DEPLOYED_CONTRACT_ADDRESS, '0x39ED559626BD40746F85097cc842Ef36CC53f2fe');
  const iface = new Interface(CREATORSHIELD_CONTRACT_ABI);
  assert.equal(iface.getFunction('registerContent')?.selector, '0x79088087');
  assert.equal(iface.getFunction('verifyContent')?.selector, '0x430fe759');
  assert.equal(iface.getError('HashAlreadyRegistered')?.selector, '0x65fe5317');
  assert.equal(iface.getError('InvalidContentHash')?.selector, '0x68e1d61b');

  const verifyFn = CREATORSHIELD_CONTRACT_ABI.find(
    (entry) => entry.type === 'function' && entry.name === 'verifyContent'
  );
  const eventEntry = CREATORSHIELD_CONTRACT_ABI.find(
    (entry) => entry.type === 'event' && entry.name === 'ContentRegistered'
  );

  assert.ok(verifyFn);
  assert.equal(verifyFn.inputs.length, 1);
  assert.equal(verifyFn.outputs?.length, 3);
  assert.deepEqual(
    verifyFn.outputs?.map((o) => [o.name, o.type]),
    [
      ['creator', 'address'],
      ['timestamp', 'uint256'],
      ['exists', 'bool'],
    ]
  );

  assert.ok(eventEntry);
});

test('parseWeb3Error categorizes wallet rejection, insufficient POL, wrong network, duplicates, gas tip cap, and RPC failures', () => {
  assert.match(parseWeb3Error({ code: 4001, message: 'User rejected request' }), /rejected/i);
  assert.match(parseWeb3Error({ code: 'INSUFFICIENT_FUNDS', message: 'insufficient funds' }), /Insufficient POL/i);
  assert.match(parseWeb3Error(new Error('Wrong network chain id 1')), /Polygon Amoy/i);
  assert.match(parseWeb3Error(new Error('execution reverted: HashAlreadyRegistered')), /already registered/i);
  assert.match(parseWeb3Error({ code: 'NETWORK_ERROR', message: 'failed to fetch' }), /RPC connection error/i);

  const gasTipErr = {
    code: 'UNKNOWN_ERROR',
    shortMessage: 'could not coalesce error',
    info: {
      error: {
        code: -32603,
        message: 'Internal JSON-RPC error.',
        data: {
          message: 'transaction underpriced: gas tip cap 1500000000, minimum needed 25000000000',
        },
      },
    },
  };
  const extracted = extractWeb3ErrorDetails(gasTipErr);
  assert.equal(extracted.nestedCode, -32603);
  assert.match(extracted.nestedDataMessage ?? '', /gas tip cap/i);
  assert.match(parseWeb3Error(gasTipErr), /25 Gwei/i);
  assert.match(parseWeb3Error(gasTipErr), /gas tip cap 1500000000/i);

  const callException = {
    code: 'CALL_EXCEPTION',
    action: 'estimateGas',
    shortMessage: 'missing revert data',
    data: '0x68e1d61b',
  };
  assert.match(parseWeb3Error(callException), /estimateGas/i);
  assert.match(parseWeb3Error(callException), /0x68e1d61b/);
});

test('isValidTransactionHash validates 32-byte EVM transaction hashes', () => {
  assert.equal(isValidTransactionHash(`0x${'a'.repeat(64)}`), true);
  assert.equal(isValidTransactionHash('0x1234'), false);
});

