# QMS Network Testnet 2 — Live Canonical Uniswap V3 (Solidity 0.8.24) & Cloudflare Indexer

This branch (`qms`) runs the official **Uniswap v3 Solidity `0.8` core and periphery contracts** (`Uniswap/v3-core@0.8` & `Uniswap/v3-periphery@0.8`, compiled with `solc 0.8.24` / `cancun` / `via_ir`) live on **QMS Network Testnet 2** (Reth Osaka EVM), aligned **100% with the canonical QMS Testnet 2 tokens used on [`testnet.qwap.xyz`](https://testnet.qwap.xyz)** and backed by a zero-cost **Cloudflare Worker + D1 OHLCV indexer** (`indexer-qms/`).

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
| Canonical Token Suite | Aligned with `https://testnet.qwap.xyz` |
| Deploy Block | `208074` |
| `POOL_INIT_CODE_HASH` | `0x92b30e8cf72430f735fa8905386e712c83dc911b6ad5bc45dc571274c31496eb` |
| Live Chart Indexer API | `https://rift-qms-indexer.zebarjadi47.workers.dev` |

---

## Live Deployed Contracts (QMS Testnet 2 — Chain ID `19480`)

### Core & Periphery Contracts (Wired to Canonical `WQMS`)

| Contract | Address | Blockscout Verification |
| --- | --- | --- |
| `UniswapV3Factory` | [`0xeb47af5aDeA34Fc1922a037C2EAc6530BF491e69`](https://testnet.qmsscan.io/address/0xeb47af5aDeA34Fc1922a037C2EAc6530BF491e69) | Live on-chain (`solc 0.8.24 cancun viaIR`) |
| `NonfungibleTokenPositionDescriptor` | [`0xEcB40084f8798c0F1E76368B2D0F27118bD8925C`](https://testnet.qmsscan.io/address/0xEcB40084f8798c0F1E76368B2D0F27118bD8925C) | **Verified** |
| `NonfungiblePositionManager` | [`0x350e4601b9ea50709a594f05f39c5DcBcDbEA828`](https://testnet.qmsscan.io/address/0x350e4601b9ea50709a594f05f39c5DcBcDbEA828) | **Verified (Exact Match)** |
| `SwapRouter` | [`0x0acf63157D590D0c3C4EAcDfd18E81cc77D695aF`](https://testnet.qmsscan.io/address/0x0acf63157D590D0c3C4EAcDfd18E81cc77D695aF) | **Verified (Exact Match)** |
| `QuoterV2` | [`0x11Fe31317716C48A64757aa2366ef2659251ffA2`](https://testnet.qmsscan.io/address/0x11Fe31317716C48A64757aa2366ef2659251ffA2) | **Verified (Exact Match)** |
| `NFTDescriptor` (Linked Library) | [`0xB4AEd7F3efD44c823fDe24e1bC912033401DAC89`](https://testnet.qmsscan.io/address/0xB4AEd7F3efD44c823fDe24e1bC912033401DAC89) | Live on-chain (`CREATE2` library) |

### Canonical QMS Testnet 2 Tokens (Aligned with `testnet.qwap.xyz`)

| Symbol | Name | Decimals | Canonical Address |
| --- | --- | --- | --- |
| `WQMS` | Wrapped QMS | `18` | [`0x9AA510295aC664A3d5A3182a3eFe959DE2B12c34`](https://testnet.qmsscan.io/address/0x9AA510295aC664A3d5A3182a3eFe959DE2B12c34) |
| `USDC` | USD Coin | `6` | [`0xDd4D61DF875cc613E1372c78827a5F4C2741bf11`](https://testnet.qmsscan.io/address/0xDd4D61DF875cc613E1372c78827a5F4C2741bf11) |
| `USDT` | Tether USD | `6` | [`0x5D1386fC130143F92511bC2D18124D3E414ed429`](https://testnet.qmsscan.io/address/0x5D1386fC130143F92511bC2D18124D3E414ed429) |
| `WETH` | Wrapped Ether | `18` | [`0x43D7c8434A5290a32C8725224870ad6f85132a31`](https://testnet.qmsscan.io/address/0x43D7c8434A5290a32C8725224870ad6f85132a31) |
| `WBTC` | Wrapped Bitcoin | `8` | [`0x5eBfE302200a5b22E182a5C0D10444Fe44b2A678`](https://testnet.qmsscan.io/address/0x5eBfE302200a5b22E182a5C0D10444Fe44b2A678) |

### Seeded Curated Canonical Uniswap V3 Pools (Indexed in Cloudflare D1)

| Market Pair | Fee Tier | Pool Address |
| --- | --- | --- |
| `QMS / USDC` (`WQMS / USDC`) | `0.30%` (`3000`) | [`0x32dECBC6a6C61c8479C454Cfc6e47d00188A20b2`](https://testnet.qmsscan.io/address/0x32dECBC6a6C61c8479C454Cfc6e47d00188A20b2) |
| `WETH / USDC` | `0.05%` (`500`) | [`0x12CD27cd171354244aADF34ebc170cC55005ff7c`](https://testnet.qmsscan.io/address/0x12CD27cd171354244aADF34ebc170cC55005ff7c) |
| `WBTC / USDC` | `0.05%` (`500`) | [`0x0c7E72E3757CBf563aBd6215f06596826574C4bc`](https://testnet.qmsscan.io/address/0x0c7E72E3757CBf563aBd6215f06596826574C4bc) |
| `USDT / USDC` | `0.05%` (`500`) | [`0x12896153EBC144B992801eb82EB13FEBeec737d2`](https://testnet.qmsscan.io/address/0x12896153EBC144B992801eb82EB13FEBeec737d2) |

All live contract addresses, canonical token metadata, pool addresses, and the Cloudflare Worker URL are centralized in [`interface/src/config/qmsContracts.ts`](../interface/src/config/qmsContracts.ts).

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

In Advanced TradingView mode, OHLCV charts are served for **curated canonical QMS pairs** (`QMS/USDC`, `WETH/USDC`, `WBTC/USDC`, `USDT/USDC`) via our free-tier Cloudflare Worker + D1 database:

- **Worker Endpoint:** `https://rift-qms-indexer.zebarjadi47.workers.dev`
- **D1 Database:** `rift-qms-charts` (tables: `sync_state`, `swaps`, `candles` across `1m`, `5m`, `15m`, `1h`, `4h`, `1d`)
- **Cron Schedule:** `* * * * *` (indexes new `Swap` logs every minute, plus instant `POST /sync` after user swaps)
- **Endpoints:**
  - `GET /health` — indexer sync block, total indexed swaps, and candle count
  - `GET /markets` — live spot price, 24h change %, and 24h USD volume for all curated pairs
  - `GET /candles?pair=QMS-USDC&tf=1h&limit=200` — OHLCV candles + live swap tape (`400 Custom pairs are not supported yet` for non-curated pairs)
  - `POST /sync` — triggers immediate incremental block sync from QMS Testnet 2 RPC
