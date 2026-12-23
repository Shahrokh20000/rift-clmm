# QMS Network Testnet 2 — Uniswap V3 (Solidity 0.8) Deployment Guide

This branch (`qms`) packages the official **Uniswap v3 Solidity `0.8` core and periphery contracts** (`Uniswap/v3-core@0.8` & `Uniswap/v3-periphery@0.8`) as a standard Foundry project targeting **QMS Network Testnet 2** (Reth Osaka EVM).

---

## Network Parameters

| Field | Value |
| --- | --- |
| Network Name | QMS Testnet 2 |
| Chain ID | `19480` (`0x4c18`) |
| Native Currency | `QMS` (18 decimals) |
| RPC URL | `https://rpc.testnet.qms.finance` |
| Block Explorer | `https://testnet.qmsscan.io` |
| Official Faucet | `https://faucet.testnet.qms.finance` |
| `POOL_INIT_CODE_HASH` | `0xbff5adb2cff90dc8a386d7fdac917914c48560a13c399e0cc70ab029ee6e3be6` |

---

## Local Build & Verification

```bash
cd contracts-qms
forge build
forge test -vv
```

The Foundry test suite (`test/QmsUniswapV3.t.sol`) validates:
1. Exact `CREATE2` `POOL_INIT_CODE_HASH` alignment between `UniswapV3Pool` creation bytecode and `PoolAddress.computeAddress`.
2. Canonical `WQMS` native wrap/unwrap.
3. Concentrated liquidity pool initialization, position minting, official `QuoterV2` quote accuracy, and `SwapRouter.exactInputSingle`.
4. Multi-hop routing (`exactInput`), LP fee collection, full liquidity removal, and NFT burn.
5. Native `QMS` swaps routed through `WQMS`.

---

## Deploying to QMS Testnet 2 (When Ready)

```bash
cd contracts-qms
cp .env.example .env
# Populate DEPLOYER_PRIVATE_KEY (testnet key funded via https://faucet.testnet.qms.finance)
source .env
forge script script/DeployQmsV3.s.sol --rpc-url qms_testnet --broadcast
```

After deployment finishes, copy the logged addresses into a single file in the frontend:

- [`interface/src/config/qmsContracts.ts`](../interface/src/config/qmsContracts.ts)

No other frontend file needs to be modified.

---

## Chart OHLCV Data Architecture (Advanced Mode)

In Advanced TradingView mode, OHLCV charts are intentionally restricted to **curated QMS pairs** (`QMS/USDC`, `WETH/USDC`, `WBTC/USDC`, `USDT/USDC`):
- **Primary (optional zero-cost indexer):** Set `VITE_QMS_CHART_API_URL` to a Cloudflare Worker + D1 endpoint (Free Tier: 100k requests/day, 5M D1 reads/day, 1-min cron across ~4–6 pools = ~1,440 RPC calls/day = `$0/mo`).
- **Secondary (on-chain fallback):** When QMS pools are deployed and `VITE_QMS_CHART_API_URL` is unset, `chartFeed.ts` aggregates recent `Swap` event logs from the pool via standard `viem` `getLogs`.
- **Custom pairs:** Non-curated pairs cleanly display `"Custom pairs are not supported yet"` inside the chart viewport while still supporting live Market Swaps.
