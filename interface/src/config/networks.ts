// ============================================================================
// networks.ts — Multi-Chain Network Registry (Seismic Testnet & QMS Testnet 2)
// ============================================================================

import type { Address, Hex } from "viem";
import {
    QMS_CHAIN_ID,
    QMS_CONTRACTS,
    QMS_EXPLORER_URL,
    QMS_FAUCET_URL,
    QMS_RPC_URL,
    QMS_TOKENS,
    isQmsContractsConfigured,
} from "./qmsContracts";

export type ChainKey = "seismic" | "qms";

export interface NetworkTokenItem {
    symbol: string;
    name: string;
    address: string;
    decimals: number;
    color: string;
}

export interface PopularPoolItem {
    address: string;
    symA: string;
    caA: string;
    symB: string;
    caB: string;
    fee: number;
    aprLabel: string;
    tvlLabel: string;
}

export interface NetworkConfig {
    key: ChainKey;
    chainId: number;
    chainIdHex: Hex;
    name: string;
    shortName: string;
    subtitlePill: string;
    isPrivateChain: boolean;
    supportsAdvancedMode: boolean;
    nativeSymbol: string;
    rpcUrl: string;
    explorerUrl: string;
    faucetUrl?: string;
    contracts: {
        factory: Address;
        swapRouter: Address;
        positionManager: Address;
        quoterV2: Address;
        wrappedNative: Address;
        intermediaries: Address[];
        poolInitCodeHash: Hex;
    };
    defaultSwapPair: {
        fromSymbol: string;
        fromAddress: string;
        toSymbol: string;
        toAddress: string;
    };
    tokens: NetworkTokenItem[];
    popularPools: PopularPoolItem[];
}

export const SEISMIC_WSIZE: Address =
    "0x2F3A25941AB75Ef97c97749343d7c71F09762e48";
export const SEISMIC_SUSDC: Address =
    "0x790701048922e265105fd6a4467a2901c2201c43";
export const SEISMIC_RFT: Address =
    "0x63130c77500Cebf7f6B9f01545Fc4F3925dFe007";
export const SEISMIC_GMIC: Address =
    "0xc59fb7a8D9bf1c5863D000724c420F701B349A92";

const qmsToken = (sym: string) =>
    QMS_TOKENS.find((t) => t.symbol === sym) || QMS_TOKENS[0];

export const NETWORKS: Record<ChainKey, NetworkConfig> = {
    seismic: {
        key: "seismic",
        chainId: 5124,
        chainIdHex: "0x1404",
        name: "Seismic Testnet",
        shortName: "Seismic",
        subtitlePill: "Shielded V3",
        isPrivateChain: true,
        supportsAdvancedMode: false,
        nativeSymbol: "SIZE",
        rpcUrl:
            import.meta.env.VITE_SEISMIC_RPC_URL ||
            "https://testnet-3.seismictest.net/rpc",
        explorerUrl: "https://seismic-testnet.socialscan.io",
        contracts: {
            factory: "0x95151b5D611dcD241b58cc5D0C86eBFDC7d88e76",
            swapRouter: "0x15D499264016C01143eb84bce319f762cFe2AB19",
            positionManager: "0xCF1e20C1063B8037A3D281D85Af00a915cC84025",
            quoterV2: "0xe5320b750Fced30B9c1eC9b30C06B3996092E032",
            wrappedNative: SEISMIC_WSIZE,
            intermediaries: [SEISMIC_SUSDC, SEISMIC_WSIZE],
            poolInitCodeHash:
                "0x6fc98a0231a3c7eb950083a093dbfff2e4ee3d4f11142855c87b26fee365281a",
        },
        defaultSwapPair: {
            fromSymbol: "GMIC",
            fromAddress: SEISMIC_GMIC,
            toSymbol: "RFT",
            toAddress: SEISMIC_RFT,
        },
        tokens: [
            {
                symbol: "GMIC",
                name: "Seismic GMIC Token",
                address: SEISMIC_GMIC,
                decimals: 18,
                color: "linear-gradient(135deg, #10b981 0%, #047857 100%)",
            },
            {
                symbol: "RFT",
                name: "Rift Protocol Token",
                address: SEISMIC_RFT,
                decimals: 18,
                color: "linear-gradient(135deg, #a855f7 0%, #6d28d9 100%)",
            },
            {
                symbol: "sUSDC",
                name: "Seismic USD Coin",
                address: SEISMIC_SUSDC,
                decimals: 6,
                color: "linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)",
            },
            {
                symbol: "SIZE",
                name: "Seismic Native",
                address: "0xnative",
                decimals: 18,
                color: "linear-gradient(135deg, #f59e0b 0%, #b45309 100%)",
            },
        ],
        popularPools: [
            {
                address: "0x96906aa4928212b4665d298788f3c7ad7e550326",
                symA: "RFT",
                caA: SEISMIC_RFT,
                symB: "GMIC",
                caB: SEISMIC_GMIC,
                fee: 3000,
                aprLabel: "142% APR",
                tvlLabel: "TVL: $1.4M",
            },
            {
                address: "0x003f091ccdb1b39ad4dc29edaf606bef692cc482",
                symA: "RFT",
                caA: SEISMIC_RFT,
                symB: "sUSDC",
                caB: SEISMIC_SUSDC,
                fee: 3000,
                aprLabel: "124% APR",
                tvlLabel: "TVL: $1.2M",
            },
            {
                address: "0xaaafd1a44a3f2de131bfa2721138cd08ac55a01b",
                symA: "GMIC",
                caA: SEISMIC_GMIC,
                symB: "sUSDC",
                caB: SEISMIC_SUSDC,
                fee: 3000,
                aprLabel: "98% APR",
                tvlLabel: "TVL: $940K",
            },
        ],
    },
    qms: {
        key: "qms",
        chainId: QMS_CHAIN_ID,
        chainIdHex: "0x4c18",
        name: "QMS Testnet 2",
        shortName: "QMS Testnet",
        subtitlePill: "QMS V3 • Standard EVM",
        isPrivateChain: false,
        supportsAdvancedMode: true,
        nativeSymbol: "QMS",
        rpcUrl: QMS_RPC_URL,
        explorerUrl: QMS_EXPLORER_URL,
        faucetUrl: QMS_FAUCET_URL,
        contracts: {
            factory: QMS_CONTRACTS.factory,
            swapRouter: QMS_CONTRACTS.swapRouter,
            positionManager: QMS_CONTRACTS.positionManager,
            quoterV2: QMS_CONTRACTS.quoterV2,
            wrappedNative: QMS_CONTRACTS.wqms,
            intermediaries: [
                qmsToken("USDC").address as Address,
                QMS_CONTRACTS.wqms,
            ],
            poolInitCodeHash: QMS_CONTRACTS.poolInitCodeHash,
        },
        defaultSwapPair: {
            fromSymbol: "QMS",
            fromAddress: qmsToken("QMS").address,
            toSymbol: "USDC",
            toAddress: qmsToken("USDC").address,
        },
        tokens: QMS_TOKENS,
        popularPools: [
            {
                address: "0x39c6ea695cf37129D8c15922d957598283A24693",
                symA: "QMS",
                caA: qmsToken("QMS").address,
                symB: "USDC",
                caB: qmsToken("USDC").address,
                fee: 3000,
                aprLabel: isQmsContractsConfigured() ? "Active V3" : "Pending Deploy",
                tvlLabel: "QMS Testnet V3",
            },
            {
                address: "0x41492A8E38753fF4926748Fe771165edAB260A21",
                symA: "WETH",
                caA: qmsToken("WETH").address,
                symB: "USDC",
                caB: qmsToken("USDC").address,
                fee: 500,
                aprLabel: isQmsContractsConfigured() ? "Active V3" : "Pending Deploy",
                tvlLabel: "QMS Testnet V3",
            },
            {
                address: "0xfBCDa32B9F13384257d82bE183199e2d04D5CCFb",
                symA: "WBTC",
                caA: qmsToken("WBTC").address,
                symB: "USDC",
                caB: qmsToken("USDC").address,
                fee: 500,
                aprLabel: isQmsContractsConfigured() ? "Active V3" : "Pending Deploy",
                tvlLabel: "QMS Testnet V3",
            },
            {
                address: "0x6A64F0A7abd8732819756742561b49CaB1886382",
                symA: "USDT",
                caA: qmsToken("USDT").address,
                symB: "USDC",
                caB: qmsToken("USDC").address,
                fee: 500,
                aprLabel: isQmsContractsConfigured() ? "Active V3" : "Pending Deploy",
                tvlLabel: "Stable V3",
            },
        ],
    },
};

const ACTIVE_CHAIN_STORAGE_KEY = "rift_active_chain";

let activeChainKey: ChainKey = (() => {
    try {
        const stored = localStorage.getItem(ACTIVE_CHAIN_STORAGE_KEY);
        if (stored === "qms" || stored === "seismic") return stored;
    } catch {
        // Ignore storage errors
    }
    return "seismic";
})();

export const getActiveChainKey = (): ChainKey => activeChainKey;

export const getActiveNetwork = (): NetworkConfig => NETWORKS[activeChainKey];

export const setActiveChainKey = (next: ChainKey): NetworkConfig => {
    activeChainKey = next;
    try {
        localStorage.setItem(ACTIVE_CHAIN_STORAGE_KEY, next);
    } catch {
        // Ignore storage errors
    }
    return NETWORKS[next];
};

export const isContractsReadyForActiveChain = (): boolean => {
    if (activeChainKey === "seismic") return true;
    return isQmsContractsConfigured();
};
