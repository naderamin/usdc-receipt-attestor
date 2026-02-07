#!/usr/bin/env node

// Solana devnet SPL token transfer verifier.
// - Fetches a transaction by signature
// - Extracts SPL-token transfer instructions (parsed)
// - Filters by mint (USDC) and optionally sender/recipient
// - Outputs an attestation JSON

import crypto from 'node:crypto';

function usage(msg) {
  if (msg) console.error(msg);
  console.error(`\nUsage:\n  node src/verify-spl-usdc-transfer.js \\\n    --rpc <solana-rpc-url> \\\n    --sig <transaction-signature> \\\n    --mint <token-mint> \\\n    [--decimals 6] [--symbol USDC] [--from <pubkey>] [--to <pubkey>]\n\nExamples:\n  node src/verify-spl-usdc-transfer.js --rpc https://api.devnet.solana.com --sig <SIG> --mint 4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU\n`);
  process.exit(2);
}

function getArg(flag) {
  const i = process.argv.indexOf(flag);
  if (i === -1) return null;
  return process.argv[i + 1] ?? null;
}

function sha256(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

function formatUnits(amountStr, decimals) {
  // amountStr is base-10 string (often already decimal in parsed transferChecked)
  // If it is an integer raw string, we format it.
  if (!amountStr) return null;
  if (amountStr.includes('.')) return amountStr;
  const raw = BigInt(amountStr);
  const base = 10n ** BigInt(decimals);
  const whole = raw / base;
  const frac = raw % base;
  const fracStr = frac.toString().padStart(decimals, '0').replace(/0+$/, '');
  return fracStr ? `${whole.toString()}.${fracStr}` : whole.toString();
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

function normPk(pk) {
  return pk ? String(pk).trim() : null;
}

function extractTransfersFromInstructions(ixs, mint, decimals, fromFilter, toFilter) {
  const out = [];
  for (const ix of ixs || []) {
    const parsed = ix?.parsed;
    const program = ix?.program;
    if (program !== 'spl-token' || !parsed) continue;

    const type = parsed.type;
    const info = parsed.info || {};

    // transferChecked includes mint; transfer may not.
    if (type !== 'transfer' && type !== 'transferChecked') continue;

    const ixMint = info.mint || null;
    if (ixMint && ixMint !== mint) continue;

    const from = normPk(info.source || info.authority || info.owner || info.multisigAuthority || info.from || null);
    const to = normPk(info.destination || info.to || null);

    // parsed amount can be string, or tokenAmount.uiAmountString
    let amount = null;
    if (info.tokenAmount?.uiAmountString != null) amount = String(info.tokenAmount.uiAmountString);
    else if (info.amount != null) amount = String(info.amount);

    const amountFormatted = formatUnits(amount, decimals);

    if (fromFilter && from !== fromFilter) continue;
    if (toFilter && to !== toFilter) continue;

    out.push({
      from,
      to,
      amountRaw: amount,
      amount: amountFormatted,
      instructionType: type,
      mint: ixMint || mint
    });
  }
  return out;
}

async function main() {
  const rpcUrl = getArg('--rpc') || 'https://api.devnet.solana.com';
  const sig = getArg('--sig');
  const mint = getArg('--mint');
  const decimals = parseInt(getArg('--decimals') || '6', 10);
  const symbol = getArg('--symbol') || 'USDC';
  const fromFilter = getArg('--from');
  const toFilter = getArg('--to');

  if (!sig) usage('Missing --sig');
  if (!mint) usage('Missing --mint');

  const tx = await rpc(rpcUrl, 'getTransaction', [sig, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]);
  if (!tx) {
    console.log(JSON.stringify({ success: false, error: 'Transaction not found (getTransaction returned null).' }, null, 2));
    process.exit(1);
  }

  const messageIxs = tx.transaction?.message?.instructions || [];
  const innerIxs = (tx.meta?.innerInstructions || []).flatMap((x) => x.instructions || []);

  const transfers = [
    ...extractTransfersFromInstructions(messageIxs, mint, decimals, fromFilter, toFilter),
    ...extractTransfersFromInstructions(innerIxs, mint, decimals, fromFilter, toFilter)
  ];

  // De-dupe by (from,to,amount,idx-ish)
  const seen = new Set();
  const uniq = [];
  for (const t of transfers) {
    const k = `${t.from}|${t.to}|${t.amountRaw}|${t.instructionType}|${t.mint}`;
    if (seen.has(k)) continue;
    seen.add(k);
    uniq.push(t);
  }

  const attestation = {
    schema: 'usdc-receipt-attestor/solana/v0.1',
    rpc: rpcUrl,
    signature: sig,
    slot: tx.slot,
    blockTime: tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : null,
    status: tx.meta?.err ? 'failed' : 'success',
    token: { mint, symbol, decimals },
    transfers: uniq,
    derived: {
      transferCount: uniq.length,
      fingerprint: sha256(JSON.stringify({ sig, mint, transfers: uniq }))
    }
  };

  const summary = {
    success: true,
    message: uniq.length
      ? `Found ${uniq.length} ${symbol} SPL transfer(s) in tx ${sig}`
      : `No ${symbol} SPL transfers found for mint ${mint} in tx ${sig}`,
    attestation
  };

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((e) => {
  console.error(JSON.stringify({ success: false, error: e.message }, null, 2));
  process.exit(1);
});
