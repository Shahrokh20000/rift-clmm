import {
    createShieldedWalletClient,
    createShieldedPublicClient,
    seismicTestnet,
} from "seismic-viem";
import type { customAccount } from "./account";
import {
    createPublicClient,
    createWalletClient,
    custom,
    fallback,
    http,
    webSocket,
    type Account,
    type Address,
    type Transport,
} from "viem";
import {
    QMS_CHAIN_ID,
    QMS_EXPLORER_URL,
    QMS_RPC_URL,
    qmsTestnetChain,
} from "../config/qmsContracts";
import type { ChainKey } from "../config/networks";

export interface Eip1193Provider {
    request: (args: {
        method: string;
        params?: unknown[] | Record<string, unknown>;
    }) => Promise<unknown>;
    on?: (event: string, listener: (...args: unknown[]) => void) => void;
    removeListener?: (
        event: string,
        listener: (...args: unknown[]) => void,
    ) => void;
}

declare global {
    interface Window {
        ethereum?: Eip1193Provider;
    }
}

export const updatedSeismicTestnet = {
    ...seismicTestnet,
    rpcUrls: {
        ...seismicTestnet.rpcUrls,
        default: {
            http: [
                import.meta.env.VITE_SEISMIC_RPC_URL ||
                    "https://testnet-3.seismictest.net/rpc",
            ],
        },
        public: {
            http: [
                import.meta.env.VITE_SEISMIC_RPC_URL ||
                    "https://testnet-3.seismictest.net/rpc",
            ],
        },
    },
};

export const createSignitureClient = async (acc: customAccount) => {
    return await createShieldedWalletClient({
        chain: updatedSeismicTestnet,
        transport: fallback(
            updatedSeismicTestnet.rpcUrls.default.http.map((rpcUrl) =>
                http(rpcUrl, { timeout: 10_000, retryCount: 1 }),
            ),
            {
                rank: false,
                retryCount: 2,
                retryDelay: 800,
            },
        ) as Transport,
        account: acc,
    });
};

export const createPubClient = async () => {
    return await createShieldedPublicClient({
        chain: updatedSeismicTestnet,
        transport: fallback(
            updatedSeismicTestnet.rpcUrls.default.http.map((rpcUrl) =>
                http(rpcUrl, { timeout: 10_000, retryCount: 1 }),
            ),
            {
                rank: false,
                retryCount: 2,
                retryDelay: 800,
            },
        ) as Transport,
    });
};

export const createWsClient = async () => {
    return await createShieldedPublicClient({
        chain: updatedSeismicTestnet,
        transport: fallback(
            (seismicTestnet.rpcUrls.default.webSocket ?? []).map((rpcUrl) =>
                webSocket(rpcUrl, { keepAlive: true }),
            ),
            {
                retryCount: 5,
                retryDelay: 1250,
            },
        ) as Transport,
    });
};

// ============================================================================
// Standard Viem Clients for QMS Network Testnet 2 (Chain ID 19480)
// ============================================================================

export const createQmsPublicClient = () => {
    return createPublicClient({
        chain: qmsTestnetChain,
        transport: http(QMS_RPC_URL, {
            timeout: 12_000,
            retryCount: 1,
        }),
    });
};

export const createQmsWalletClientFromPk = (acc: Account) => {
    return createWalletClient({
        account: acc,
        chain: qmsTestnetChain,
        transport: http(QMS_RPC_URL, {
            timeout: 15_000,
            retryCount: 1,
        }),
    });
};

export const createQmsWalletClientFromInjected = (address: Address) => {
    if (!window.ethereum) {
        throw new Error(
            "No browser wallet detected. Install MetaMask or Rabby, or connect with a session key.",
        );
    }
    return createWalletClient({
        account: address,
        chain: qmsTestnetChain,
        transport: custom(window.ethereum),
    });
};

export const ensureInjectedQmsChain = async (): Promise<void> => {
    if (!window.ethereum) {
        throw new Error("No injected browser wallet found.");
    }
    const chainIdHex = `0x${QMS_CHAIN_ID.toString(16)}`;
    try {
        await window.ethereum.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: chainIdHex }],
        });
    } catch (err: unknown) {
        const code = (err as { code?: number })?.code;
        if (code === 4902) {
            await window.ethereum.request({
                method: "wallet_addEthereumChain",
                params: [
                    {
                        chainId: chainIdHex,
                        chainName: "QMS Testnet 2",
                        nativeCurrency: {
                            name: "QMS",
                            symbol: "QMS",
                            decimals: 18,
                        },
                        rpcUrls: [QMS_RPC_URL],
                        blockExplorerUrls: [QMS_EXPLORER_URL],
                    },
                ],
            });
        } else {
            throw err;
        }
    }
};

export const connectInjectedQmsWallet = async (): Promise<{
    address: Address;
    walletClient: QmsWalletClient;
}> => {
    if (!window.ethereum) {
        throw new Error(
            "No EVM browser wallet detected (MetaMask / Rabby). Install one or use the Session Key tab.",
        );
    }
    const accounts = (await window.ethereum.request({
        method: "eth_requestAccounts",
    })) as Address[];
    if (!accounts || accounts.length === 0) {
        throw new Error("No wallet account authorized.");
    }
    await ensureInjectedQmsChain();
    const address = accounts[0];
    const walletClient = createQmsWalletClientFromInjected(address);
    return { address, walletClient };
};

export type sigClient = Awaited<ReturnType<typeof createSignitureClient>>;
export type pubClient = Awaited<ReturnType<typeof createPubClient>>;
export type socketClient = Awaited<ReturnType<typeof createWsClient>>;
export type QmsPublicClient = ReturnType<typeof createQmsPublicClient>;
export type QmsWalletClient =
    | ReturnType<typeof createQmsWalletClientFromPk>
    | ReturnType<typeof createQmsWalletClientFromInjected>;

export type AnyPublicClient = pubClient | QmsPublicClient;
export type AnyWalletClient = sigClient | QmsWalletClient;

let cachedQmsPublic: QmsPublicClient | null = null;
let cachedSeismicPublic: pubClient | null = null;

export const getQmsPublicClient = (): QmsPublicClient => {
    if (!cachedQmsPublic) {
        cachedQmsPublic = createQmsPublicClient();
    }
    return cachedQmsPublic;
};

export const getPublicClientForChain = async (
    chainKey: ChainKey,
): Promise<AnyPublicClient> => {
    if (chainKey === "qms") {
        return getQmsPublicClient();
    }
    if (!cachedSeismicPublic) {
        cachedSeismicPublic = await createPubClient();
    }
    return cachedSeismicPublic;
};
