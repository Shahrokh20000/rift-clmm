# QMS Network Testnet 2 — Live Uniswap V3 (Solidity 0.8) Deployment & Cloudflare Indexer

This branch (`qms`) runs the official **Uniswap v3 Solidity `0.8` core and periphery contracts** (`Uniswap/v3-core@0.8` & `Uniswap/v3-periphery@0.8`) live on **QMS Network Testnet 2** (Reth Osaka EVM), backed by a zero-cost **Cloudflare Worker + D1 OHLCV indexer** (`indexer-qms/`).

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
| Deploy Block | `203912` |
| Live Chart Indexer API | `https://rift-qms-indexer.zebarjadi47.workers.dev` |

---

## Live Deployed Contracts (QMS Testnet 2 — Chain ID `19480`)

### Core & Periphery Contracts

| Contract | Address | Blockscout Verification |
| --- | --- | --- |
| `WQMS` (Wrapped Native QMS) | [`0x3878f7c507B84DE5730EcdF3D504893a30f3eF81`](https://testnet.qmsscan.io/address/0x3878f7c507B84DE5730EcdF3D504893a30f3eF81) | Verified |
| `UniswapV3Factory` | [`0x31394CBBac90A6d487F2E5b26d1B948276a3f088`](https://testnet.qmsscan.io/address/0x31394CBBac90A6d487F2E5b26d1B948276a3f088) | Live on-chain (`solc 0.8.17 viaIR`) |
| `NFTDescriptor` (Library) | [`0x749074AF840B5C78390609ECA307fd963289A378`](https://testnet.qmsscan.io/address/0x749074AF840B5C78390609ECA307fd963289A378) | Verified |
| `NonfungibleTokenPositionDescriptor` | [`0x597cD3b3C666401D192e0B3a1066cF4a7A667533`](https://testnet.qmsscan.io/address/0x597cD3b3C666401D192e0B3a1066cF4a7A667533) | Verified |
| `NonfungiblePositionManager` | [`0x72bE4b5AB23789a59DE3682Ab5F6637812d6DaE7`](https://testnet.qmsscan.io/address/0x72bE4b5AB23789a59DE3682Ab5F6637812d6DaE7) | Live on-chain (`solc 0.8.17 viaIR`) |
| `SwapRouter` | [`0xc1c55E858811FDBc283A9eee7C88F47aD9E9F986`](https://testnet.qmsscan.io/address/0xc1c55E858811FDBc283A9eee7C88F47aD9E9F986) | Verified |
| `QuoterV2` | [`0x98FAD03087fE4B3ABD05CC427DeC3ac2083FC05C`](https://testnet.qmsscan.io/address/0x98FAD03087fE4B3ABD05CC427DeC3ac2083FC05C) | Verified |

### Testnet ERC-20 Tokens (`MockERC20` with public testnet `mint`)

| Symbol | Decimals | Address | Blockscout Verification |
| --- | --- | --- | --- |
| `USDC` | `6` | [`0x70B24C4cb04c3c19490fcB918bEC9aEd0d185397`](https://testnet.qmsscan.io/address/0x70B24C4cb04c3c19490fcB918bEC9aEd0d185397) | Verified |
| `USDT` | `6` | [`0x167035f8166d3Fed648ffFf96f345147B6E178B3`](https://testnet.qmsscan.io/address/0x167035f8166d3Fed648ffFf96f345147B6E178B3) | Verified |
| `WETH` | `18` | [`0x665F3F901FF12c71974e4d024376F07BB5Fb52f7`](https://testnet.qmsscan.io/address/0x665F3F901FF12c71974e4d024376F07BB5Fb52f7) | Verified |
| `WBTC` | `8` | [`0x0212C73EA46BD1B6040706ac954B185B2D9Cb692`](https://testnet.qmsscan.io/address/0x0212C73EA46BD1B6040706ac954B185B2D9Cb692) | Verified |

### Seeded Curated Uniswap V3 Pools (Indexed in Cloudflare D1)

| Market Pair | Fee Tier | Pool Address |
| --- | --- | --- |
| `QMS / USDC` (`WQMS / USDC`) | `0.30%` (`3000`) | [`0x39c6ea695cf37129D8c15922d957598283A24693`](https://testnet.qmsscan.io/address/0x39c6ea695cf37129D8c15922d957598283A24693) |
| `WETH / USDC` | `0.05%` (`500`) | [`0x41492A8E38753fF4926748Fe771165edAB260A21`](https://testnet.qmsscan.io/address/0x41492A8E38753fF4926748Fe771165edAB260A21) |
| `WBTC / USDC` | `0.05%` (`500`) | [`0xfBCDa32B9F13384257d82bE183199e2d04D5CCFb`](https://testnet.qmsscan.io/address/0xfBCDa32B9F13384257d82bE183199e2d04D5CCFb) |
| `USDT / USDC` | `0.05%` (`500`) | [`0x6A64F0A7abd8732819756742561b49CaB1886382`](https://testnet.qmsscan.io/address/0x6A64F0A7abd8732819756742561b49CaB1886382) |

All live contract addresses, token metadata, pool addresses, and the Cloudflare Worker URL are centralized in [`interface/src/config/qmsContracts.ts`](../interface/src/config/qmsContracts.ts).

---

## Local Build & Foundry Tests

```bash
cd contracts-qms
forge build
forge test -vv
```

The Foundry test suite (`test/QmsUniswapV3.t.sol`) validates:
1. Canonical `PoolAddress.computeAddress` factory lookup alignment across `via_ir` builds.
2. Canonical `WQMS` native wrap/unwrap.
3. Concentrated liquidity pool initialization, position minting, official `QuoterV2` quote accuracy, and `SwapRouter.exactInputSingle`.
4. Multi-hop routing (`exactInput`), LP fee collection, full liquidity removal, and NFT burn.
5. Native `QMS` swaps routed through `WQMS`.

---

## Cloudflare Worker + D1 Chart Indexer (`indexer-qms/`)

In Advanced TradingView mode, OHLCV charts are served for **curated QMS pairs** (`QMS/USDC`, `WETH/USDC`, `WBTC/USDC`, `USDT/USDC`) via our free-tier Cloudflare Worker + D1 database:

- **Worker Endpoint:** `https://rift-qms-indexer.zebarjadi47.workers.dev`
- **D1 Database:** `rift-qms-charts` (tables: `sync_state`, `swaps`, `candles` across `1m`, `5m`, `15m`, `1h`, `4h`, `1d`)
- **Cron Schedule:** `* * * * *` (indexes new `Swap` logs every minute, plus instant `POST /sync` after user swaps)
- **Endpoints:**
  - `GET /health` — indexer sync block, total indexed swaps, and candle count
  - `GET /markets` — live spot price, 24h change %, and 24h USD volume for all curated pairs
  - `GET /candles?pair=QMS-USDC&tf=1h&limit=200` — OHLCV candles + live swap tape (`400 Custom pairs are not supported yet` for non-curated pairs)
  - `POST /sync` — triggers immediate incremental block sync from QMS Testnet 2 RPC
