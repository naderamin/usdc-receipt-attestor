#!/usr/bin/env node

import crypto from 'node:crypto';

function usage(msg) {
  if (msg) console.error(msg);
  console.error(`\nUsage:\n  node src/verify-erc20-transfer.js --rpc <url> --tx <hash> --token <address> [--decimals 6] [--symbol USDC] [--from <addr>] [--to <addr>]\n`);
  process.exit(2);
}

function getArg(flag) {
  const i = process.argv.indexOf(flag);
  if (i === -1) return null;
  return process.argv[i + 1] ?? null;
}

function normAddr(a) {
  if (!a) return null;
  return a.toLowerCase();
}

async function rpc(rpcUrl, method, params) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(`RPC error: ${JSON.stringify(j.error)}`);
  return j.result;
}

function hexToInt(h) {
  if (!h) return null;
  return parseInt(h, 16);
}

function hexToBigInt(h) {
  if (!h) return 0n;
  return BigInt(h);
}

function formatUnits(amountRaw, decimals) {
  const d = BigInt(decimals);
  const base = 10n ** d;
  const whole = amountRaw / base;
  const frac = amountRaw % base;
  const fracStr = frac.toString().padStart(Number(decimals), '0').replace(/0+$/, '');
  return fracStr ? `${whole.toString()}.${fracStr}` : whole.toString();
}

// keccak256("Transfer(address,address,uint256)")
const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

function topicToAddress(topic) {
  // topic is 32-byte hex with 0x prefix; address is last 20 bytes
  if (!topic?.startsWith('0x') || topic.length !== 66) return null;
  return '0x' + topic.slice(26);
}

function sha256(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

async function main() {
  const rpcUrl = getArg('--rpc');
  const txHash = getArg('--tx');
  const token = normAddr(getArg('--token'));
  const decimals = parseInt(getArg('--decimals') || '6', 10);
  const symbol = getArg('--symbol') || 'USDC';
  const fromFilter = normAddr(getArg('--from'));
  const toFilter = normAddr(getArg('--to'));

  if (!rpcUrl) usage('Missing --rpc');
  if (!txHash) usage('Missing --tx');
  if (!token) usage('Missing --token');

  const [chainIdHex, receipt] = await Promise.all([
    rpc(rpcUrl, 'eth_chainId', []),
    rpc(rpcUrl, 'eth_getTransactionReceipt', [txHash])
  ]);

  if (!receipt) {
    console.log(JSON.stringify({ success: false, error: 'Transaction not found (no receipt yet).' }, null, 2));
    process.exit(1);
  }

  const block = await rpc(rpcUrl, 'eth_getBlockByHash', [receipt.blockHash, false]);

  const transfers = [];
  for (const log of receipt.logs || []) {
    if (normAddr(log.address) !== token) continue;
    if (!log.topics || log.topics.length < 3) continue;
    if (normAddr(log.topics[0]) !== TRANSFER_TOPIC) continue;

    const from = normAddr(topicToAddress(log.topics[1]));
    const to = normAddr(topicToAddress(log.topics[2]));
    const amountRaw = hexToBigInt(log.data);

    if (fromFilter && from !== fromFilter) continue;
    if (toFilter && to !== toFilter) continue;

    transfers.push({
      from,
      to,
      amountRaw: amountRaw.toString(),
      amount: formatUnits(amountRaw, decimals)
    });
  }

  const attestation = {
    schema: 'usdc-receipt-attestor/v0.1',
    chainId: hexToInt(chainIdHex),
    txHash,
    status: receipt.status === '0x1' ? 'success' : 'failed',
    blockNumber: hexToInt(receipt.blockNumber),
    blockHash: receipt.blockHash,
    blockTime: block?.timestamp ? new Date(hexToInt(block.timestamp) * 1000).toISOString() : null,
    token: { address: token, symbol, decimals },
    transfers,
    derived: {
      transferCount: transfers.length,
      fingerprint: sha256(JSON.stringify({ txHash, token, transfers }))
    }
  };

  const summary = {
    success: true,
    message: transfers.length
      ? `Found ${transfers.length} ${symbol} Transfer log(s) in tx ${txHash}`
      : `No ${symbol} Transfer logs found for token ${token} in tx ${txHash}`,
    attestation
  };

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((e) => {
  console.error(JSON.stringify({ success: false, error: e.message }, null, 2));
  process.exit(1);
});
