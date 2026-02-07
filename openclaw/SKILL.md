---
name: usdc-receipt-attestor
version: 0.1.0
description: Verify USDC (ERC-20) testnet transfers from a tx hash and output an attestation JSON.
---

# USDC Receipt Attestor (OpenClaw Skill)

This skill is a tiny helper for hackathons and agent commerce demos.

## What it does

Given a testnet tx hash and an ERC-20 token address (USDC), it:
- fetches the tx receipt
- extracts `Transfer` logs
- outputs a JSON attestation you can store or include in submissions

## Usage

### Solana devnet (SPL USDC)

```bash
node src/verify-spl-usdc-transfer.js \
  --rpc https://api.devnet.solana.com \
  --sig <TX_SIGNATURE> \
  --mint 4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU \
  --decimals 6 \
  --symbol USDC
```

### EVM testnet (ERC-20 USDC)

```bash
node src/verify-erc20-transfer.js \
  --rpc <RPC_URL> \
  --tx <TX_HASH> \
  --token <USDC_TOKEN_ADDRESS> \
  --decimals 6 \
  --symbol USDC
```

Optional filters:

```bash
--from 0xSender
--to   0xRecipient
```

## Safety
- Testnet only is recommended.
- Do not provide private keys.

