// ============================================================================
// qmsContracts.ts — Live Canonical Config for QMS Network Testnet 2 (19480)
// ============================================================================
// Tokens aligned 100% with canonical QMS Testnet 2 / https://testnet.qwap.xyz
// Core & Periphery (Uniswap V3 Solidity 0.8.24) verified on https://testnet.qmsscan.io

import { defineChain, zeroAddress, type Address, type Hex } from "viem";

export const QMS_CHAIN_ID = 19480;
export const RIFT_APP_BUILD = "qms-canonical-v2";
export const QMS_RPC_URL =
    import.meta.env.VITE_QMS_RPC_URL || "https://rpc.testnet.qms.finance";
export const QMS_EXPLORER_URL = "https://testnet.qmsscan.io";
export const QMS_FAUCET_URL = "https://faucet.testnet.qms.finance";

/**
 * Cloudflare Worker + D1 Curated OHLCV & Live Swap Indexer API endpoint.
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
// 1. DEPLOYED UNISWAP V3 (SOLIDITY 0.8.24) CORE & PERIPHERY ON QMS TESTNET 2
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
    factory: "0xeb47af5aDeA34Fc1922a037C2EAc6530BF491e69",
    swapRouter: "0x0acf63157D590D0c3C4EAcDfd18E81cc77D695aF",
    positionManager: "0x350e4601b9ea50709a594f05f39c5DcBcDbEA828",
    quoterV2: "0x11Fe31317716C48A64757aa2366ef2659251ffA2",
    positionDescriptor: "0xEcB40084f8798c0F1E76368B2D0F27118bD8925C",
    nftDescriptor: "0xB4AEd7F3efD44c823fDe24e1bC912033401DAC89",
    // Canonical QMS Testnet 2 Wrapped QMS (aligned with testnet.qwap.xyz)
    wqms: "0x9AA510295aC664A3d5A3182a3eFe959DE2B12c34",
    poolInitCodeHash:
        "0x92b30e8cf72430f735fa8905386e712c83dc911b6ad5bc45dc571274c31496eb",
};

// ============================================================================
// 2. CANONICAL QMS TESTNET 2 TOKEN REGISTRY (ALIGNED WITH testnet.qwap.xyz)
// ============================================================================
export interface QmsTokenConfig {
    symbol: string;
    name: string;
    address: string; // "0xnative" or canonical QMS Testnet 2 ERC-20 address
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
        name: "USD Coin",
        address: "0xDd4D61DF875cc613E1372c78827a5F4C2741bf11",
        decimals: 6,
        color: "linear-gradient(135deg, #2775CA 0%, #1d4ed8 100%)",
    },
    {
        symbol: "USDT",
        name: "Tether USD",
        address: "0x5D1386fC130143F92511bC2D18124D3E414ed429",
        decimals: 6,
        color: "linear-gradient(135deg, #26A17B 0%, #047857 100%)",
    },
    {
        symbol: "WETH",
        name: "Wrapped Ether",
        address: "0x43D7c8434A5290a32C8725224870ad6f85132a31",
        decimals: 18,
        color: "linear-gradient(135deg, #627EEA 0%, #4338ca 100%)",
    },
    {
        symbol: "WBTC",
        name: "Wrapped Bitcoin",
        address: "0x5eBfE302200a5b22E182a5C0D10444Fe44b2A678",
        decimals: 8,
        color: "linear-gradient(135deg, #F7931A 0%, #b45309 100%)",
    },
];

// ============================================================================
// 3. CURATED CHART PAIRS (CLOUDFLARE D1 + CANONICAL ON-CHAIN V3 POOLS)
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
        poolAddress: "0x32dECBC6a6C61c8479C454Cfc6e47d00188A20b2",
        previewPrice: 0.4981,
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
        poolAddress: "0x12CD27cd171354244aADF34ebc170cC55005ff7c",
        previewPrice: 1551.08,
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
        poolAddress: "0x0c7E72E3757CBf563aBd6215f06596826574C4bc",
        previewPrice: 47793.65,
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
        poolAddress: "0x12896153EBC144B992801eb82EB13FEBeec737d2",
        previewPrice: 1.0,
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
