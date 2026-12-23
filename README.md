# Rift CLMM (`qms` Branch — Multi-Chain V3 DEX + Pro Trading Terminal)

**Live Official Uniswap V3 (Solidity `0.8`) on QMS Network Testnet 2 + Hybrid Confidential CLMM on Seismic Testnet**

[![CI](https://github.com/Shahrokh20000/rift-clmm/actions/workflows/ci.yml/badge.svg?branch=qms)](https://github.com/Shahrokh20000/rift-clmm/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-e6d3c1.svg)](LICENSE)

🌐 **Live Hub:** [https://riftprotocol.xyz](https://riftprotocol.xyz) · 💱 **Live Swap:** [https://swap.riftprotocol.xyz](https://swap.riftprotocol.xyz) · 🛡️ **Rift Escrow:** [https://escrow.riftprotocol.xyz](https://escrow.riftprotocol.xyz)  
🔍 **QMS Explorer:** [https://testnet.qmsscan.io](https://testnet.qmsscan.io) · 📊 **QMS Chart Indexer:** [https://rift-qms-indexer.zebarjadi47.workers.dev/health](https://rift-qms-indexer.zebarjadi47.workers.dev/health) · 🐦 **X:** [@riftprotocolxyz](https://x.com/riftprotocolxyz)

---

## Overview (`qms` Ecosystem Contribution Branch)

The **`qms` branch** deploys **Rift CLMM** live on **QMS Network Testnet 2 (`Chain ID 19480`)** alongside Seismic Testnet (`Chain ID 5124`), combining official **Uniswap V3 (Solidity `0.8`)** concentrated liquidity, a zero-cost **Cloudflare Worker + D1 OHLCV indexer**, and an institutional-grade **Basic / Advanced TradingView interface** written in **pure HTML, CSS, and TypeScript** (zero React) powered by `@wagmi/core` + `mipd` (EIP-6963) + standard `viem`.

This Uniswap V3 deployment serves as an open-source DeFi liquidity contribution to the QMS ecosystem and as the spot liquidity/oracle settlement primitive for Rift Protocol's upcoming **QMS Escrow** and **Perpetuals** architecture.

---

## Live QMS Testnet 2 Deployment (`Chain ID 19480`)

| Component | Address / URL |
| --- | --- |
| `WQMS` (Wrapped Native QMS) | [`0x3878f7c507B84DE5730EcdF3D504893a30f3eF81`](https://testnet.qmsscan.io/address/0x3878f7c507B84DE5730EcdF3D504893a30f3eF81) |
| `UniswapV3Factory` | [`0x31394CBBac90A6d487F2E5b26d1B948276a3f088`](https://testnet.qmsscan.io/address/0x31394CBBac90A6d487F2E5b26d1B948276a3f088) |
| `NonfungiblePositionManager` | [`0x72bE4b5AB23789a59DE3682Ab5F6637812d6DaE7`](https://testnet.qmsscan.io/address/0x72bE4b5AB23789a59DE3682Ab5F6637812d6DaE7) |
| `SwapRouter` | [`0xc1c55E858811FDBc283A9eee7C88F47aD9E9F986`](https://testnet.qmsscan.io/address/0xc1c55E858811FDBc283A9eee7C88F47aD9E9F986) |
| `QuoterV2` | [`0x98FAD03087fE4B3ABD05CC427DeC3ac2083FC05C`](https://testnet.qmsscan.io/address/0x98FAD03087fE4B3ABD05CC427DeC3ac2083FC05C) |
| Curated Pools (`QMS/USDC`, `WETH/USDC`, `WBTC/USDC`, `USDT/USDC`) | See [`docs/QMS_CONTRACTS.md`](docs/QMS_CONTRACTS.md) |
| Cloudflare D1 OHLCV Indexer | [`https://rift-qms-indexer.zebarjadi47.workers.dev`](https://rift-qms-indexer.zebarjadi47.workers.dev/markets) |

---

## Key Architecture Highlights

### 1. Official Uniswap V3 Solidity `0.8` Contracts (`contracts-qms/`)
- Sourced directly from official upstream [`Uniswap/v3-core@0.8`](https://github.com/Uniswap/v3-core/tree/0.8) and [`Uniswap/v3-periphery@0.8`](https://github.com/Uniswap/v3-periphery/tree/0.8).
- Packaged as a standard Foundry project (`solc 0.8.17`, `via_ir = true`, `optimizer_runs = 200`, `evm_version = "london"`), with `PoolAddress.computeAddress` wired directly to `IUniswapV3Factory.getPool` to eliminate `via_ir` init-code-hash drift.
- Includes canonical **`WQMS.sol`**, **`MockERC20.sol`**, **`DeployQmsV3.s.sol`**, and full Foundry test suite (**5/5 passing**).

### 2. Zero-Cost Cloudflare Worker + D1 Chart Indexer (`indexer-qms/`)
- Indexes live `Swap` events from the 4 curated QMS V3 pools into Cloudflare D1 (`sync_state`, `swaps`, `candles` across `1m`, `5m`, `15m`, `1h`, `4h`, `1d`) via 1-minute Cron trigger + post-swap instant `POST /sync`.
- Serves `/health`, `/markets`, and `/candles` with CORS headers and enforces curated-pair gating (`400 Custom pairs are not supported yet` for unindexed pools).

### 3. Multi-Chain Pure HTML/CSS/TS Frontend (`interface/`)
- **Zero React:** Lightweight, fully auditable pure HTML + CSS + TypeScript (Vite) + RainbowKit-style Vanilla TS Wallet Kit (`@wagmi/core` + `mipd` EIP-6963 discovery + standard `viem` + Account Profile modal).
- **Basic Mode:** Live Swap (exact input, exact output, single-hop, multi-hop, native wrap/unwrap), Concentrated Liquidity Pool creation & LP NFT management (`mint`, `increaseLiquidity`, `collect`, `decreaseLiquidity`, on-chain SVG `tokenURI`), 1-click QMS ERC-20 testnet faucet, and Seismic Testnet (`5124`) shielded V3 parity.
- **Advanced Mode (QMS Exclusive — Pro TradingView Terminal):**
  - Chain-gated on Seismic Testnet with a clear private-chain notice and 1-click switch to QMS Testnet 2.
  - Powered by **TradingView `lightweight-charts` v5** with **0 indicators enabled by default**, logical-coordinate interactive SVG drawing engine (Crosshair, Trendline, Ray, HLine, Parallel Channel, Fib Retracement, Box, Measure, Text, OHLC Magnet Snap, Undo/Redo, Hide/Show, PNG Snapshot, `%`/`log`/`auto`, live clock), live **Cloudflare D1 Feed**, **Orderbook (`Coming Soon`) | Live Trades**, **Buy / Sell** (`Market` wired to QMS `SwapRouter`; `Limit` & `Scale` marked `Coming Soon`), and bottom **Balances / Trade History / LP Positions**.

---

## Monorepo Structure (`qms` Branch)

| Path | Description |
| --- | --- |
| [`contracts-qms/`](contracts-qms) | Official Uniswap V3 (`0.8`) core + periphery + `WQMS` Foundry package deployed on QMS Testnet 2 (`19480`) |
| [`indexer-qms/`](indexer-qms) | Cloudflare Worker + D1 OHLCV candle & live swap indexer for curated QMS pools |
| [`contracts/`](contracts) | Original Seismic Foundry (`sforge`) hybrid ERC20/SRC20 contracts for Seismic Testnet (`5124`) |
| [`interface/`](interface) | Multi-chain Vite + pure HTML/CSS/TS interface with Wallet Kit and Basic / Advanced TradingView modes |
| [`interface/src/config/qmsContracts.ts`](interface/src/config/qmsContracts.ts) | Single config registry for all live QMS contract addresses, pools, tokens, and Cloudflare Worker URL |
| [`docs/QMS_CONTRACTS.md`](docs/QMS_CONTRACTS.md) | Live QMS Testnet 2 contract registry, verification table, and Cloudflare indexer reference |

---

## Local Setup & Verification

```bash
# 1. Run QMS Uniswap V3 Foundry tests
cd contracts-qms && forge test -vv

# 2. Run Frontend locally (http://localhost:5173)
cd ../interface && npm ci && npm run dev

# 3. Deploy or inspect Cloudflare Worker + D1 indexer
cd ../indexer-qms && npm ci && npx wrangler deploy
```

---

## License

Released under the [MIT License](LICENSE).
