// ============================================================================
// qmsContracts.ts — Single Drop-In Config for QMS Network Testnet 2 (19480)
// ============================================================================
// After deploying contracts from `contracts-qms/script/DeployQmsV3.s.sol`,
// paste the deployed addresses below. No other frontend file needs changes.

import { defineChain, zeroAddress, type Address, type Hex } from "viem";

export const QMS_CHAIN_ID = 19480;
export const QMS_RPC_URL =
    import.meta.env.VITE_QMS_RPC_URL || "https://rpc.testnet.qms.finance";
export const QMS_EXPLORER_URL = "https://testnet.qmsscan.io";
export const QMS_FAUCET_URL = "https://faucet.testnet.qms.finance";

/**
 * Optional Cloudflare Worker + D1 OHLCV API endpoint for curated pairs.
 * Leave empty to fall back to on-chain Swap logs (when deployed) or labeled
 * testnet preview candles (while contracts are not yet deployed).
 *
 * Expected GET route:
 *   `${QMS_CHART_API_URL}/candles?pair=QMS-USDC&tf=1h&limit=200`
 */
export const QMS_CHART_API_URL: string =
    import.meta.env.VITE_QMS_CHART_API_URL || "";

export const qmsTestnetChain = defineChain({
    id: QMS_CHAIN_ID,
    name: "QMS Testnet 2",
    nativeCurrency: {
        name: "QMS",
        symbol: "QMS",
        decimals: 18,
    },
    rpcUrls: {
        default: {
            http: [QMS_RPC_URL],
        },
        public: {
            http: [QMS_RPC_URL],
        },
    },
    blockExplorers: {
        default: {
            name: "QMS Testnet Scan",
            url: QMS_EXPLORER_URL,
        },
    },
    testnet: true,
});

// ============================================================================
// 1. UNISWAP V3 (SOLIDITY 0.8) CORE & PERIPHERY CONTRACT ADDRESSES ON QMS
// ============================================================================
// Replace every 0x0000... placeholder with the deployed address from
// `forge script script/DeployQmsV3.s.sol --rpc-url qms_testnet --broadcast`.
export const QMS_CONTRACTS: {
    factory: Address;
    swapRouter: Address;
    positionManager: Address;
    quoterV2: Address;
    positionDescriptor: Address;
    nftDescriptor: Address;
    wqms: Address;
    poolInitCodeHash: Hex;
} = {
    factory: "0x0000000000000000000000000000000000000000",
    swapRouter: "0x0000000000000000000000000000000000000000",
    positionManager: "0x0000000000000000000000000000000000000000",
    quoterV2: "0x0000000000000000000000000000000000000000",
    positionDescriptor: "0x0000000000000000000000000000000000000000",
    nftDescriptor: "0x0000000000000000000000000000000000000000",
    wqms: "0x0000000000000000000000000000000000000000",
    // Automatically matched to `contracts-qms` UniswapV3Pool creationCode hash
    poolInitCodeHash:
        "0xbff5adb2cff90dc8a386d7fdac917914c48560a13c399e0cc70ab029ee6e3be6",
};

// ============================================================================
// 2. QMS TESTNET TOKEN REGISTRY
// ============================================================================
// Distinct sentinel addresses (0x000...0001..0004) are used before deployment
// so token selection & pair switching work cleanly in local UI preview.
// Replace each address with the canonical ERC-20 address on QMS Testnet 2.
export interface QmsTokenConfig {
    symbol: string;
    name: string;
    address: string; // "0xnative" or 0x... ERC20 address
    decimals: number;
    color: string;
}

export const QMS_NATIVE_SENTINEL = "0xnative";

export const QMS_TOKENS: QmsTokenConfig[] = [
    {
        symbol: "QMS",
        name: "QMS Native",
        address: QMS_NATIVE_SENTINEL,
        decimals: 18,
        color: "linear-gradient(135deg, #c21e40 0%, #7f1027 100%)",
    },
    {
        symbol: "WQMS",
        name: "Wrapped QMS",
        address:
            QMS_CONTRACTS.wqms === zeroAddress
                ? "0x0000000000000000000000000000000000000005"
                : QMS_CONTRACTS.wqms,
        decimals: 18,
        color: "linear-gradient(135deg, #9f1239 0%, #4c0519 100%)",
    },
    {
        symbol: "USDC",
        name: "USD Coin (QMS Testnet)",
        address: "0x0000000000000000000000000000000000000001",
        decimals: 6,
        color: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
    },
    {
        symbol: "USDT",
        name: "Tether USD (QMS Testnet)",
        address: "0x0000000000000000000000000000000000000002",
        decimals: 6,
        color: "linear-gradient(135deg, #10b981 0%, #047857 100%)",
    },
    {
        symbol: "WETH",
        name: "Wrapped Ether (QMS Testnet)",
        address: "0x0000000000000000000000000000000000000003",
        decimals: 18,
        color: "linear-gradient(135deg, #6366f1 0%, #4338ca 100%)",
    },
    {
        symbol: "WBTC",
        name: "Wrapped Bitcoin (QMS Testnet)",
        address: "0x0000000000000000000000000000000000000004",
        decimals: 8,
        color: "linear-gradient(135deg, #f59e0b 0%, #b45309 100%)",
    },
];

// ============================================================================
// 3. CURATED CHART PAIRS (ADVANCED TRADINGVIEW MODE)
// ============================================================================
// Only pairs listed here are indexed for TradingView OHLCV charts (ideal for
// Cloudflare Workers + D1 Free Tier). Any other pair renders:
// "Custom pairs are not supported yet" inside the chart panel.
export interface CuratedMarketPair {
    id: string; // e.g. "QMS-USDC"
    baseSymbol: string;
    quoteSymbol: string;
    baseAddress: string;
    quoteAddress: string;
    baseDecimals: number;
    quoteDecimals: number;
    fee: number;
    poolAddress: Address;
    previewPrice: number;
    previewChange24h: number;
    previewVolume24h: number;
    pricePrecision: number;
}

const bySymbol = (sym: string): QmsTokenConfig =>
    QMS_TOKENS.find((t) => t.symbol === sym) || QMS_TOKENS[0];

export const QMS_CURATED_PAIRS: CuratedMarketPair[] = [
    {
        id: "QMS-USDC",
        baseSymbol: "QMS",
        quoteSymbol: "USDC",
        baseAddress: bySymbol("QMS").address,
        quoteAddress: bySymbol("USDC").address,
        baseDecimals: 18,
        quoteDecimals: 6,
        fee: 3000,
        poolAddress: zeroAddress,
        previewPrice: 0.0842,
        previewChange24h: 6.15,
        previewVolume24h: 701_240,
        pricePrecision: 5,
    },
    {
        id: "WETH-USDC",
        baseSymbol: "WETH",
        quoteSymbol: "USDC",
        baseAddress: bySymbol("WETH").address,
        quoteAddress: bySymbol("USDC").address,
        baseDecimals: 18,
        quoteDecimals: 6,
        fee: 500,
        poolAddress: zeroAddress,
        previewPrice: 3185.4,
        previewChange24h: 2.3,
        previewVolume24h: 1_842_100,
        pricePrecision: 2,
    },
    {
        id: "WBTC-USDC",
        baseSymbol: "WBTC",
        quoteSymbol: "USDC",
        baseAddress: bySymbol("WBTC").address,
        quoteAddress: bySymbol("USDC").address,
        baseDecimals: 8,
        quoteDecimals: 6,
        fee: 500,
        poolAddress: zeroAddress,
        previewPrice: 94250.0,
        previewChange24h: 1.84,
        previewVolume24h: 2_615_000,
        pricePrecision: 2,
    },
    {
        id: "USDT-USDC",
        baseSymbol: "USDT",
        quoteSymbol: "USDC",
        baseAddress: bySymbol("USDT").address,
        quoteAddress: bySymbol("USDC").address,
        baseDecimals: 6,
        quoteDecimals: 6,
        fee: 500,
        poolAddress: zeroAddress,
        previewPrice: 1.0002,
        previewChange24h: 0.02,
        previewVolume24h: 912_500,
        pricePrecision: 4,
    },
];

// ============================================================================
// 4. CONFIGURATION HELPERS
// ============================================================================
const PLACEHOLDER_PREFIX = "0x000000000000000000000000000000000000000";

export const isPlaceholderAddress = (addr?: string | null): boolean => {
    if (!addr) return true;
    const lower = addr.toLowerCase();
    if (lower === QMS_NATIVE_SENTINEL) return false;
    return lower === zeroAddress || lower.startsWith(PLACEHOLDER_PREFIX);
};

export const isQmsContractsConfigured = (): boolean => {
    return (
        !isPlaceholderAddress(QMS_CONTRACTS.factory) &&
        !isPlaceholderAddress(QMS_CONTRACTS.swapRouter) &&
        !isPlaceholderAddress(QMS_CONTRACTS.positionManager) &&
        !isPlaceholderAddress(QMS_CONTRACTS.quoterV2) &&
        !isPlaceholderAddress(QMS_CONTRACTS.wqms)
    );
};

export const findCuratedPairById = (
    pairId: string,
): CuratedMarketPair | undefined => {
    return QMS_CURATED_PAIRS.find(
        (p) => p.id.toLowerCase() === pairId.toLowerCase(),
    );
};

export const findCuratedPairBySymbols = (
    symA: string,
    symB: string,
): CuratedMarketPair | undefined => {
    const a = symA.toUpperCase() === "WQMS" ? "QMS" : symA.toUpperCase();
    const b = symB.toUpperCase() === "WQMS" ? "QMS" : symB.toUpperCase();
    return QMS_CURATED_PAIRS.find(
        (p) =>
            (p.baseSymbol === a && p.quoteSymbol === b) ||
            (p.baseSymbol === b && p.quoteSymbol === a),
    );
};
