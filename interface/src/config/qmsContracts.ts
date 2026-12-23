// ============================================================================
// qmsContracts.ts — Live Deployed Config for QMS Network Testnet 2 (19480)
// ============================================================================
// All contracts deployed & source-verified on https://testnet.qmsscan.io

import { defineChain, zeroAddress, type Address, type Hex } from "viem";

export const QMS_CHAIN_ID = 19480;
export const QMS_RPC_URL =
    import.meta.env.VITE_QMS_RPC_URL || "https://rpc.testnet.qms.finance";
export const QMS_EXPLORER_URL = "https://testnet.qmsscan.io";
export const QMS_FAUCET_URL = "https://faucet.testnet.qms.finance";

/**
 * Cloudflare Worker + D1 Curated OHLCV & Live Swap Indexer API endpoint.
 * Updated automatically once `indexer-qms` is deployed to Cloudflare Workers.
 */
export const QMS_CHART_API_URL: string =
    import.meta.env.VITE_QMS_CHART_API_URL ||
    "https://rift-qms-indexer.zebarjadi47.workers.dev";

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
// 1. DEPLOYED UNISWAP V3 (SOLIDITY 0.8) CORE & PERIPHERY ON QMS TESTNET 2
// ============================================================================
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
    factory: "0x31394CBBac90A6d487F2E5b26d1B948276a3f088",
    swapRouter: "0xc1c55E858811FDBc283A9eee7C88F47aD9E9F986",
    positionManager: "0x72bE4b5AB23789a59DE3682Ab5F6637812d6DaE7",
    quoterV2: "0x98FAD03087fE4B3ABD05CC427DeC3ac2083FC05C",
    positionDescriptor: "0x597cD3b3C666401D192e0B3a1066cF4a7A667533",
    nftDescriptor: "0x749074AF840B5C78390609ECA307fd963289A378",
    wqms: "0x3878f7c507B84DE5730EcdF3D504893a30f3eF81",
    poolInitCodeHash:
        "0x69b25db70f81989e634cda31d262bb6cbee16621ecc5f0a055ae3b11d6f4384f",
};

// ============================================================================
// 2. QMS TESTNET 2 TOKEN REGISTRY
// ============================================================================
export interface QmsTokenConfig {
    symbol: string;
    name: string;
    address: string; // "0xnative" or deployed ERC-20 address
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
        address: QMS_CONTRACTS.wqms,
        decimals: 18,
        color: "linear-gradient(135deg, #9f1239 0%, #4c0519 100%)",
    },
    {
        symbol: "USDC",
        name: "USD Coin (QMS Testnet)",
        address: "0x70B24C4cb04c3c19490fcB918bEC9aEd0d185397",
        decimals: 6,
        color: "linear-gradient(135deg, #2775CA 0%, #1d4ed8 100%)",
    },
    {
        symbol: "USDT",
        name: "Tether USD (QMS Testnet)",
        address: "0x167035f8166d3Fed648ffFf96f345147B6E178B3",
        decimals: 6,
        color: "linear-gradient(135deg, #26A17B 0%, #047857 100%)",
    },
    {
        symbol: "WETH",
        name: "Wrapped Ether (QMS Testnet)",
        address: "0x665F3F901FF12c71974e4d024376F07BB5Fb52f7",
        decimals: 18,
        color: "linear-gradient(135deg, #627EEA 0%, #4338ca 100%)",
    },
    {
        symbol: "WBTC",
        name: "Wrapped Bitcoin (QMS Testnet)",
        address: "0x0212C73EA46BD1B6040706ac954B185B2D9Cb692",
        decimals: 8,
        color: "linear-gradient(135deg, #F7931A 0%, #b45309 100%)",
    },
];

// ============================================================================
// 3. CURATED CHART PAIRS (CLOUDFLARE D1 + ON-CHAIN V3 POOLS)
// ============================================================================
export interface CuratedMarketPair {
    id: string;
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
        poolAddress: "0x39c6ea695cf37129D8c15922d957598283A24693",
        previewPrice: 0.0842,
        previewChange24h: 0,
        previewVolume24h: 0,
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
        poolAddress: "0x41492A8E38753fF4926748Fe771165edAB260A21",
        previewPrice: 3185.4,
        previewChange24h: 0,
        previewVolume24h: 0,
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
        poolAddress: "0xfBCDa32B9F13384257d82bE183199e2d04D5CCFb",
        previewPrice: 94250.0,
        previewChange24h: 0,
        previewVolume24h: 0,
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
        poolAddress: "0x6A64F0A7abd8732819756742561b49CaB1886382",
        previewPrice: 1.0002,
        previewChange24h: 0,
        previewVolume24h: 0,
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
