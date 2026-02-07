# USDC Receipt Attestor (OpenClaw Skill)

A small OpenClaw-compatible skill/utility that verifies an **ERC-20 token transfer** from an **EVM testnet** transaction hash and outputs a structured **receipt + attestation JSON**.

Designed for agent-native hackathons where participants need verifiable proof of USDC testnet payments without pasting explorer links everywhere.

## What it does

Given:
- `--rpc` EVM JSON-RPC endpoint (testnet)
- `--tx` transaction hash
- `--token` token contract address (USDC on your chosen testnet)

It:
- fetches the tx receipt + block
- parses ERC-20 `Transfer(address,address,uint256)` logs
- (optionally) filters by `--to` / `--from`
- returns an attestation JSON you can store, sign, or include in submissions

## Quick start (Solana devnet)

USDC devnet mint (commonly used): `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`

```bash
node src/verify-spl-usdc-transfer.js \
  --rpc https://api.devnet.solana.com \
  --sig YOUR_TX_SIGNATURE \
  --mint 4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU \
  --decimals 6 \
  --symbol USDC
```

## Quick start (EVM testnet)

```bash
node src/verify-erc20-transfer.js \
  --rpc https://base-sepolia-rpc.publicnode.com \
  --tx 0xYOUR_TX_HASH \
  --token 0xUSDC_TOKEN_ADDRESS \
  --decimals 6 \
  --symbol USDC
```

## Output

Prints:
- human-readable summary
- JSON block (`attestation`) with fields:
  - `chainId`, `txHash`, `blockNumber`, `blockTime`
  - `token` (address, symbol, decimals)
  - `transfers[]` (from, to, amountRaw, amount)

## Notes
- This tool does **not** require Etherscan/Basescan API keys.
- Works best on testnets. Do not feed it secrets.

## License
MIT
