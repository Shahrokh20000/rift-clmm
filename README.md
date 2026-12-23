# Rift CLMM (`qms` Branch — Multi-Chain V3 DEX + Pro Trading Terminal)

**Official Uniswap V3 (Solidity `0.8`) for QMS Network Testnet 2 + Hybrid Confidential CLMM for Seismic Testnet**

[![CI](https://github.com/Shahrokh20000/rift-clmm/actions/workflows/ci.yml/badge.svg?branch=qms)](https://github.com/Shahrokh20000/rift-clmm/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-e6d3c1.svg)](LICENSE)

🌐 **Live Hub:** [https://riftprotocol.xyz](https://riftprotocol.xyz) · 💱 **Live Swap:** [https://swap.riftprotocol.xyz](https://swap.riftprotocol.xyz) · 🛡️ **Rift Escrow:** [https://escrow.riftprotocol.xyz](https://escrow.riftprotocol.xyz)  
🔍 **QMS Explorer:** [https://testnet.qmsscan.io](https://testnet.qmsscan.io) · 🚰 **QMS Faucet:** [https://faucet.testnet.qms.finance](https://faucet.testnet.qms.finance) · 🐦 **X:** [@riftprotocolxyz](https://x.com/riftprotocolxyz)

---

## Overview (`qms` Ecosystem Contribution Branch)

The **`qms` branch** extends **Rift CLMM** from Seismic Testnet (`Chain ID 5124`) to **QMS Network Testnet 2 (`Chain ID 19480`)**, bringing concentrated liquidity infrastructure (Uniswap V3) and an institutional-grade **Basic / Advanced TradingView interface** built in **pure HTML, CSS, and TypeScript** (zero React) powered by standard `viem`.

This Uniswap V3 deployment serves as an open-source DeFi liquidity contribution to the QMS ecosystem and as the spot liquidity/oracle settlement primitive for Rift Protocol's upcoming **QMS Escrow** and **Perpetuals** architecture.

---

## What's New on Branch `qms`

### 1. Official Uniswap V3 Solidity `0.8` Contracts (`contracts-qms/`)
- Sourced directly from official upstream [`Uniswap/v3-core@0.8`](https://github.com/Uniswap/v3-core/tree/0.8) and [`Uniswap/v3-periphery@0.8`](https://github.com/Uniswap/v3-periphery/tree/0.8).
- Packaged as a clean standard Foundry project (`solc 0.8.17`, `via_ir = true`, `optimizer_runs = 200`, `evm_version = "london"`).
- Includes canonical **`WQMS.sol`** (WETH9-compatible wrapper for native `QMS`), **`MockERC20.sol`**, a ready-to-run **`DeployQmsV3.s.sol`** deployment script, and a full Foundry test suite (**5/5 passing** covering `CREATE2` `POOL_INIT_CODE_HASH` alignment, `WQMS`, `NonfungiblePositionManager`, `QuoterV2`, single & multi-hop `SwapRouter`, fee collection, and NFT burn).

### 2. Multi-Chain Standard `viem` + `seismic-viem` Frontend (`interface/`)
- **Pure HTML + CSS + TypeScript (Vite)** — zero React, fully auditable and lightweight.
- **Single-File QMS Contract Registry:** Drop deployed QMS contract & token addresses directly into [`interface/src/config/qmsContracts.ts`](interface/src/config/qmsContracts.ts).
- **Full Feature Parity on QMS via Standard `viem`:**
  - MetaMask / Rabby / EIP-1193 browser wallet connect with auto `wallet_addEthereumChain` for **QMS Testnet 2 (`0x4c18`)** + optional local testnet session key mode.
  - Native `QMS` & ERC-20 balances (`getBalance` / `balanceOf`), ERC-20 approvals, direct pool lookups (`factory.getPool`, `slot0`), official `QuoterV2` quoting via `simulateContract`, single & multi-hop swaps via `SwapRouter`, concentrated liquidity mint/increase/collect/decrease/burn via `NonfungiblePositionManager`, and dedicated QMS Faucet view.
  - Seismic Testnet (`5124`) continues operating untouched via `seismic-viem` shielded clients (`SRC20`).

### 3. Modern `Basic | Advanced` Trading Mode Toggle
- **Basic Mode:** Classic Rift Swap, Concentrated Liquidity Pool management, Faucet, and Analytics Hub — available on both Seismic Testnet and QMS Testnet 2.
- **Advanced Mode (QMS Exclusive — TradingView Terminal):**
  - Chain-gated: Attempting to open Advanced Mode on Seismic Testnet displays a clear restriction notice (*"Advanced trading is not supported for private chains yet. Switch chain to QMS Testnet 2 and retry."*) with a 1-click **Switch to QMS Testnet** action.
  - Built with official **TradingView `lightweight-charts` v5** (candlesticks + line mode + volume histogram + live OHLCV hover legend + `1m/5m/15m/1h/4h/1d` timeframes + `EMA 9`, `EMA 21`, `SMA 50`, `Bollinger Bands (20,2)` + interactive left drawing toolbar with Crosshair, Trendline, Horizontal Line, Price Range Measure, and Clear).
  - Curated QMS markets (`QMS/USDC`, `WETH/USDC`, `WBTC/USDC`, `USDT/USDC`) wired to modular `chartFeed.ts` (Cloudflare Workers + D1 API hook -> on-chain Swap logs -> labeled testnet preview); non-curated custom pairs cleanly show `"Custom pairs are not supported yet"` while keeping Market Swaps active.
  - Exchange layout with **Orderbook (`Coming Soon`) | Live Trades**, **Buy / Sell** (`Market` wired to QMS V3 SwapRouter; `Limit` & `Scale` marked `Coming Soon`), bottom **Balances / Open Orders (`Coming Soon`) / Trade History / LP Positions**, and live QMS Testnet block ticker bar.

---

## Monorepo Structure (`qms` Branch)

| Path | Description |
| --- | --- |
| [`contracts-qms/`](contracts-qms) | Official Uniswap V3 (`0.8`) core + periphery + `WQMS` Foundry package targeting QMS Testnet 2 (`19480`) |
| [`contracts/`](contracts) | Original Seismic Foundry (`sforge`) hybrid ERC20/SRC20 contracts for Seismic Testnet (`5124`) |
| [`interface/`](interface) | Multi-chain Vite + pure HTML/CSS/TS interface with Basic & Advanced TradingView modes |
| [`interface/src/config/qmsContracts.ts`](interface/src/config/qmsContracts.ts) | Single drop-in config file for deployed QMS contract & token addresses |
| [`docs/QMS_CONTRACTS.md`](docs/QMS_CONTRACTS.md) | QMS Testnet 2 contract build, test, deployment, and chart feed guide |
| [`supabase/`](supabase) | Seismic Discord-gated faucet Edge Function & schema |

---

## Local Setup & Verification

### 1. QMS Uniswap V3 (`0.8`) Contracts (`forge`)

```bash
cd contracts-qms
forge build
forge test -vv
```

### 2. Frontend Interface (`Vite + Pure HTML/CSS/TS`)

```bash
cd interface
npm ci
npm run dev
```

Production typecheck & build:

```bash
npm run build
```

---

## License

Released under the [MIT License](LICENSE).
