# Rift CLMM — Technical Architecture Specification (`v0.1 Beta`)

**Hybrid ERC20 / SRC20 Concentrated Liquidity Market Maker on Seismic Testnet (`Chain ID: 5124`)**

---

## 1. Overview

**Rift CLMM** is a concentrated liquidity decentralized exchange deployed on **Seismic Testnet (`Chain ID: 5124`)**. Built upon tick-based concentrated liquidity mechanics, Rift CLMM extends both smart-contract settlement libraries and the TypeScript/`seismic-viem` web interface so **standard ERC20 assets** (`RFT`, `GMIC`) and **Seismic Shielded ERC20 (`SRC20`) assets** (`WSIZE`, `sUSDC`) share a single unified liquidity layer.

> **v0.1 Beta Transparency Notice**
> The current testnet release keeps pool and token events (`Mint`, `Burn`, `Swap`, `Transfer`, `Approval`) as standard Solidity logs for deterministic indexing, invariant verification, and live UI debugging prior to shielded event migration.

---

## 2. Core & Periphery Smart Contract Architecture

### 2.1 Unified Tick-Based Core (`contracts/src/core/`)
- **`UniswapV3Factory` & `UniswapV3PoolDeployer`:** Deploys canonical concentrated liquidity pools across fee tiers (`0.05%`, `0.30%`, `1.00%`) and exposes `poolBytecodeHash()` (`keccak256(type(UniswapV3Pool).creationCode)`) for deterministic bytecode verification.
- **`UniswapV3Pool`:** Executes tick-range concentrated liquidity math (`TickMath`, `SqrtPriceMath`, `SwapMath`, `Oracle` TWAP observations) while settling both standard and shielded tokens through Rift's hybrid `TransferHelper`.

### 2.2 Hybrid ERC20 / SRC20 Transfer & Approval Fallback
Standard EVM AMMs invoke `transfer(address,uint256)`, `transferFrom(address,address,uint256)`, and `approve(address,uint256)`. On Seismic, `SRC20` contracts accept shielded integer arguments (`suint256`), producing distinct 4-byte selectors:

| Operation | Primary Attempt (ERC20) | Automatic Fallback (SRC20) |
| --- | --- | --- |
| `safeTransfer` | `transfer(address,uint256)` | `transfer(address,suint256)` |
| `safeTransferFrom` | `transferFrom(address,address,uint256)` | `transferFrom(address,address,suint256)` |
| `safeApprove` | `approve(address,uint256)` | `approve(address,suint256)` |

Both `contracts/src/core/libraries/TransferHelper.sol` and `contracts/src/periphery/libraries/TransferHelper.sol` implement this dual-selector fallback, allowing mixed pools (`ERC20/SRC20`, `ERC20/ERC20`, and `SRC20/SRC20`) inside a single factory and router.

### 2.3 Shielded Native Wrapper (`WSIZE.sol` & `PeripheryPayments.sol`)
- `WSIZE` wraps native `SIZE` while storing balances (`mapping(address => suint256)`) and allowances (`mapping(address => mapping(address => suint256))`) in Seismic shielded storage.
- Caller-restricted read methods (`balanceOf`, `allowance`) enforce that only the account owner (or approved spender for `allowance`) can query shielded state via `seismic-viem` signed reads.
- `PeripheryPayments` and `PeripheryPaymentsWithFee` unwrap `WSIZE` via `withdraw(suint256)` and receive canonical `WETH9` and `tokenDescriptor` addresses via constructor parameters (no hardcoded testnet addresses).

### 2.4 Factory-Resolved Pool Lookup (`PoolAddress.sol`)
Instead of relying exclusively on a hardcoded `CREATE2` init code hash that can drift across compiler flags (`ssolc` / `--via-ir`), `PoolAddress.computeAddress` resolves the deployed canonical pool directly from `factory.getPool(token0, token1, fee)` and validates non-zero deployment.

---

## 3. Client & Off-Chain Architecture

### 3.1 Encrypted Calldata & Signed Reads (`interface/`)
- Uses `seismic-viem` (`createShieldedWalletClient`, `createShieldedPublicClient`, `signedReadContract`) to route shielded writes for `SRC20` tokens and authenticated reads for private balances/allowances.
- Implements client-side concentrated liquidity math (`TickMath.ts`, `liquidityMath.ts`, `sqrt.ts`, `priceToTick.ts`) for exact tick bounds, price-impact previews, and LP position valuation.

### 3.2 Sybil-Resistant Testnet Faucet (`supabase/functions/claim-faucet/`)
- Authenticates claimants via **Discord OAuth JWT**, strictly validates EVM wallet format (`/^0x[a-fA-F0-9]{40}$/`), enforces a **24-hour cooldown** per Discord ID and wallet address in Postgres (`faucet_claims`) prior to broadcasting, and rolls back the lock row if RPC execution fails.

---

## 4. Roadmap (In Development)

1. **Shielded Event Migration:** Transition beta transparency logs to Seismic-native encrypted event emission once off-chain indexing benchmarks are finalized.
2. **Multi-Hop Quoter & Routing Optimizations:** Automated route discovery across hybrid `ERC20`/`SRC20` pools.
3. **External Security Audit:** Independent audit of `WSIZE`, hybrid `TransferHelper`, and periphery payment flows ahead of mainnet release.
