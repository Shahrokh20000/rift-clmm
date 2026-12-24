# Rift CLMM (`qms` Branch — Multi-Chain V3 DEX + Pro Trading Terminal)

**Live Canonical Uniswap V3 (Solidity `0.8.24`) on QMS Network Testnet 2 + Hybrid Confidential CLMM on Seismic Testnet**

[![CI](https://github.com/Shahrokh20000/rift-clmm/actions/workflows/ci.yml/badge.svg?branch=qms)](https://github.com/Shahrokh20000/rift-clmm/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-e6d3c1.svg)](LICENSE)

🌐 **Live Hub:** [https://riftprotocol.xyz](https://riftprotocol.xyz) · 💱 **Live Swap:** [https://swap.riftprotocol.xyz](https://swap.riftprotocol.xyz) · 🛡️ **Rift Escrow:** [https://escrow.riftprotocol.xyz](https://escrow.riftprotocol.xyz)  
🔍 **QMS Explorer:** [https://testnet.qmsscan.io](https://testnet.qmsscan.io) · 📊 **QMS Chart Indexer:** [https://rift-qms-indexer.zebarjadi47.workers.dev/health](https://rift-qms-indexer.zebarjadi47.workers.dev/health) · 🐦 **X:** [@riftprotocolxyz](https://x.com/riftprotocolxyz)

---

## Overview (`qms` Ecosystem Contribution Branch)

The **`qms` branch** deploys **Rift CLMM** live on **QMS Network Testnet 2 (`Chain ID 19480`)** using the **official canonical QMS Testnet 2 token suite (100% aligned with `testnet.qwap.xyz`)** alongside Seismic Testnet (`Chain ID 5124`). It combines verified official **Uniswap V3 (Solidity `0.8.24`)** concentrated liquidity, a zero-cost **Cloudflare Worker + D1 OHLCV indexer**, and an institutional-grade **Basic / Advanced TradingView interface** written in **pure HTML, CSS, and TypeScript** (zero React) powered by `@wagmi/core` + `mipd` (EIP-6963) + standard `viem`.

---

## Live Canonical QMS Testnet 2 Deployment (`Chain ID 19480`)

| Component | Address / URL | Status |
| --- | --- | --- |
| Canonical `WQMS` (QMS Testnet 2) | [`0x9AA510295aC664A3d5A3182a3eFe959DE2B12c34`](https://testnet.qmsscan.io/address/0x9AA510295aC664A3d5A3182a3eFe959DE2B12c34) | Canonical · Verified |
| `UniswapV3Factory` | [`0xeb47af5aDeA34Fc1922a037C2EAc6530BF491e69`](https://testnet.qmsscan.io/address/0xeb47af5aDeA34Fc1922a037C2EAc6530BF491e69) | Live on-chain |
| `NonfungibleTokenPositionDescriptor` | [`0xEcB40084f8798c0F1E76368B2D0F27118bD8925C`](https://testnet.qmsscan.io/address/0xEcB40084f8798c0F1E76368B2D0F27118bD8925C) | **Verified** |
| `NonfungiblePositionManager` | [`0x350e4601b9ea50709a594f05f39c5DcBcDbEA828`](https://testnet.qmsscan.io/address/0x350e4601b9ea50709a594f05f39c5DcBcDbEA828) | **Verified** |
| `SwapRouter` | [`0x0acf63157D590D0c3C4EAcDfd18E81cc77D695aF`](https://testnet.qmsscan.io/address/0x0acf63157D590D0c3C4EAcDfd18E81cc77D695aF) | **Verified** |
| `QuoterV2` | [`0x11Fe31317716C48A64757aa2366ef2659251ffA2`](https://testnet.qmsscan.io/address/0x11Fe31317716C48A64757aa2366ef2659251ffA2) | **Verified** |
| Canonical Curated Pools (`QMS/USDC`, `WETH/USDC`, `WBTC/USDC`, `USDT/USDC`) | See [`docs/QMS_CONTRACTS.md`](docs/QMS_CONTRACTS.md) | Seeded & Indexed |
| Cloudflare D1 OHLCV Indexer | [`https://rift-qms-indexer.zebarjadi47.workers.dev`](https://rift-qms-indexer.zebarjadi47.workers.dev/markets) | Live (`* * * * *` Cron) |

---

## Key Architecture Highlights

### 1. Official Uniswap V3 Solidity `0.8.24` Contracts (`contracts-qms/`)
- Sourced directly from official upstream [`Uniswap/v3-core@0.8`](https://github.com/Uniswap/v3-core/tree/0.8) and [`Uniswap/v3-periphery@0.8`](https://github.com/Uniswap/v3-periphery/tree/0.8).
- Compiled with `solc 0.8.24`, `evm_version = "cancun"`, `via_ir = true`, `optimizer_runs = 200`, wired directly to QMS Testnet 2's canonical `WQMS`, `USDC`, `USDT`, `WETH`, and `WBTC` tokens.
- Includes `PoolAddress.computeAddress` factory lookup alignment and full Foundry test suite (**5/5 passing**).

### 2. Zero-Cost Cloudflare Worker + D1 Chart Indexer (`indexer-qms/`)
- Indexes live `Swap` events from all 4 canonical curated QMS V3 pools into Cloudflare D1 (`sync_state`, `swaps`, `candles` across `1m`, `5m`, `15m`, `1h`, `4h`, `1d`) via 1-minute Cron trigger + post-swap instant `POST /sync`.
- Serves `/health`, `/markets`, and `/candles` with CORS headers and enforces curated-pair gating (`400 Custom pairs are not supported yet` for unindexed pools).

### 3. Multi-Chain Pure HTML/CSS/TS Frontend (`interface/`)
- **Zero React:** Lightweight pure HTML + CSS + TypeScript (Vite) + RainbowKit-style Vanilla TS Wallet Kit (`@wagmi/core` + `mipd` EIP-6963 discovery + standard `viem` + Account Profile modal).
- **Basic Mode:** Live Swap (exact input, exact output, single-hop, multi-hop, native wrap/unwrap), Concentrated Liquidity Pool creation & LP NFT management (`mint`, `increaseLiquidity`, `collect`, `decreaseLiquidity`, on-chain SVG `tokenURI`), Canonical QMS Testnet 2 Asset directory & Faucet links, and Seismic Testnet (`5124`) shielded V3 parity.
- **Advanced Mode (QMS Exclusive — Pro TradingView Terminal):**
  - Chain-gated on Seismic Testnet with a clear private-chain notice and 1-click switch to QMS Testnet 2.
  - Powered by **TradingView `lightweight-charts` v5** with **0 indicators enabled by default**, logical-coordinate interactive SVG drawing engine (Crosshair, Trendline, Ray, HLine, Parallel Channel, Fib Retracement, Box, Measure, Text, OHLC Magnet Snap, Undo/Redo, Hide/Show, PNG Snapshot, `%`/`log`/`auto`, live clock), live **Cloudflare D1 Feed**, **Orderbook (`Coming Soon`) | Live Trades**, **Buy / Sell** (`Market` wired to QMS `SwapRouter`; `Limit` & `Scale` marked `Coming Soon`), and bottom **Balances / Trade History / LP Positions**.

---

## Monorepo Structure (`qms` Branch)

| Path | Description |
| --- | --- |
| [`contracts-qms/`](contracts-qms) | Official Uniswap V3 (`0.8.24`) core + periphery Foundry package deployed on QMS Testnet 2 (`19480`) |
| [`indexer-qms/`](indexer-qms) | Cloudflare Worker + D1 OHLCV candle & live swap indexer for canonical curated QMS pools |
| [`contracts/`](contracts) | Original Seismic Foundry (`sforge`) hybrid ERC20/SRC20 contracts for Seismic Testnet (`5124`) |
| [`interface/`](interface) | Multi-chain Vite + pure HTML/CSS/TS interface with Wallet Kit and Basic / Advanced TradingView modes |
| [`interface/src/config/qmsContracts.ts`](interface/src/config/qmsContracts.ts) | Single config registry for all live canonical QMS contract addresses, tokens, pools, and Cloudflare Worker URL |
| [`docs/QMS_CONTRACTS.md`](docs/QMS_CONTRACTS.md) | Live canonical QMS Testnet 2 contract registry, verification table, and Cloudflare indexer reference |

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
