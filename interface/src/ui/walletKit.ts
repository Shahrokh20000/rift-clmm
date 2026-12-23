// ============================================================================
// walletKit.ts — RainbowKit-Style Vanilla TS Wallet Kit (@wagmi/core + mipd)
// ============================================================================
// Pure TypeScript (zero React!), using @wagmi/core + EIP-6963 (mipd) + viem.
// Styled to match Rift's RainbowKit theme from x1-escrow (#120C10 / #B91C3C).

import {
    createConfig,
    connect,
    disconnect,
    getAccount,
    http,
    injected,
    reconnect,
    watchAccount,
    type Config,
} from "@wagmi/core";
import { createStore, type EIP6963ProviderDetail } from "mipd";
import {
    createWalletClient,
    custom,
    formatUnits,
    type Address,
} from "viem";
import { generatePrivateKey } from "viem/accounts";
import {
    QMS_CHAIN_ID,
    QMS_EXPLORER_URL,
    QMS_RPC_URL,
    qmsTestnetChain,
} from "../config/qmsContracts";
import {
    ensureInjectedQmsChain,
    getQmsPublicClient,
    type Eip1193Provider,
    type QmsWalletClient,
} from "../assets/clients";
import { showLog } from "../assets/log";

export interface WalletKitCallbacks {
    onQmsInjectedConnected: (
        address: Address,
        walletClient: QmsWalletClient,
        walletName: string,
    ) => void;
    onQmsPkConnectRequested: (pk: string) => Promise<void>;
    onDisconnected: () => void;
    getCurrentState: () => {
        isConnected: boolean;
        address: string;
        connectionType: "pk" | "injected" | null;
    };
}

interface CatalogWallet {
    id: string;
    name: string;
    rdnsHints: string[];
    installUrl: string;
    iconSvg: string;
}

const POPULAR_WALLETS: CatalogWallet[] = [
    {
        id: "metamask",
        name: "MetaMask",
        rdnsHints: ["io.metamask", "io.metamask.flask"],
        installUrl: "https://metamask.io/download/",
        iconSvg: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#1C1418"/><path d="M25.6 6.2L17.3 12.4L18.8 8.8L25.6 6.2Z" fill="#E17726"/><path d="M6.4 6.2L14.6 12.5L13.2 8.8L6.4 6.2Z" fill="#E27625"/><path d="M22.6 21.4L20.4 24.8L25.1 26.1L26.5 21.5L22.6 21.4Z" fill="#E27625"/><path d="M5.5 21.5L6.9 26.1L11.6 24.8L9.4 21.4L5.5 21.5Z" fill="#E27625"/><path d="M11.3 15.1L10 17.1L14.7 17.3L14.5 12.3L11.3 15.1Z" fill="#E27625"/><path d="M20.7 15.1L17.4 12.2L17.3 17.3L22 17.1L20.7 15.1Z" fill="#E27625"/><path d="M11.6 24.8L14.4 23.4L12 21.5L11.6 24.8Z" fill="#D5BFB2"/><path d="M17.6 23.4L20.4 24.8L20 21.5L17.6 23.4Z" fill="#D5BFB2"/><path d="M14.4 23.4L17.6 23.4L17.2 20.5L14.8 20.5L14.4 23.4Z" fill="#C0AC9D"/></svg>`,
    },
    {
        id: "rabby",
        name: "Rabby Wallet",
        rdnsHints: ["io.rabby"],
        installUrl: "https://rabby.io/",
        iconSvg: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#7084FF"/><path d="M9.5 19.5C9.5 14.8 13.2 11.5 17.8 11.5C21.5 11.5 24 13.7 24 16.8C24 20.2 21.2 22.5 17 22.5H12.5C10.8 22.5 9.5 21.2 9.5 19.5Z" fill="#FFFFFF"/><path d="M12 13.2L10.3 8.8C10 8 10.9 7.4 11.6 7.9L15.4 11.2" fill="#E0E7FF"/><circle cx="19.5" cy="16.4" r="1.4" fill="#4338CA"/></svg>`,
    },
    {
        id: "okx",
        name: "OKX Wallet",
        rdnsHints: ["com.okex.wallet"],
        installUrl: "https://www.okx.com/web3",
        iconSvg: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#0B0B0D"/><rect x="7" y="7" width="5.5" height="5.5" rx="1.2" fill="#FFFFFF"/><rect x="19.5" y="7" width="5.5" height="5.5" rx="1.2" fill="#FFFFFF"/><rect x="13.25" y="13.25" width="5.5" height="5.5" rx="1.2" fill="#FFFFFF"/><rect x="7" y="19.5" width="5.5" height="5.5" rx="1.2" fill="#FFFFFF"/><rect x="19.5" y="19.5" width="5.5" height="5.5" rx="1.2" fill="#FFFFFF"/></svg>`,
    },
    {
        id: "coinbase",
        name: "Coinbase Wallet",
        rdnsHints: ["com.coinbase.wallet"],
        installUrl: "https://www.coinbase.com/wallet/downloads",
        iconSvg: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#0052FF"/><circle cx="16" cy="16" r="9.5" fill="#FFFFFF"/><rect x="12.8" y="12.8" width="6.4" height="6.4" rx="1.6" fill="#0052FF"/></svg>`,
    },
    {
        id: "rainbow",
        name: "Rainbow",
        rdnsHints: ["me.rainbow"],
        installUrl: "https://rainbow.me/download",
        iconSvg: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#0E2A5C"/><path d="M8 22A10 10 0 0 1 18 12" stroke="#FF494A" stroke-width="3.2" stroke-linecap="round"/><path d="M11 22A7 7 0 0 1 18 15" stroke="#FFCB33" stroke-width="3.2" stroke-linecap="round"/><path d="M14 22A4 4 0 0 1 18 18" stroke="#38BDF8" stroke-width="3.2" stroke-linecap="round"/></svg>`,
    },
    {
        id: "trust",
        name: "Trust Wallet",
        rdnsHints: ["com.trustwallet.app"],
        installUrl: "https://trustwallet.com/download",
        iconSvg: `<svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="32" height="32" rx="8" fill="#0500FF"/><path d="M16 7.5L23.5 10.6V16.4C23.5 20.6 20.3 23.7 16 25.2C11.7 23.7 8.5 20.6 8.5 16.4V10.6L16 7.5Z" stroke="#FFFFFF" stroke-width="2.4" fill="none"/></svg>`,
    },
];

const escapeHtml = (s: string): string =>
    (s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

export class QmsWalletKit {
    private wagmiConfig: Config;
    private mipdStore = createStore();
    private discovered: EIP6963ProviderDetail[] = [];
    private callbacks: WalletKitCallbacks;
    private activeWalletName = "Browser Wallet";

    private modalEl: HTMLElement | null = null;
    private accountModalEl: HTMLElement | null = null;
    private showPkPanel = false;

    constructor(callbacks: WalletKitCallbacks) {
        this.callbacks = callbacks;

        this.wagmiConfig = createConfig({
            chains: [qmsTestnetChain],
            connectors: [injected()],
            multiInjectedProviderDiscovery: true,
            transports: {
                [qmsTestnetChain.id]: http(QMS_RPC_URL),
            },
        });

        this.discovered = [...this.mipdStore.getProviders()];
        this.mipdStore.subscribe((providers) => {
            this.discovered = [...providers];
            if (this.modalEl && !this.modalEl.classList.contains("hidden")) {
                this.renderWalletList();
            }
        });

        this.setupWagmiWatcher();
    }

    public initDom(): void {
        this.modalEl = document.getElementById("qms-walletkit-modal");
        this.accountModalEl = document.getElementById("qms-account-modal");

        document
            .getElementById("close-walletkit-modal")
            ?.addEventListener("click", () => this.closeConnectModal());

        this.modalEl?.addEventListener("click", (e) => {
            if (e.target === this.modalEl) this.closeConnectModal();
        });

        document
            .getElementById("close-qms-account-modal")
            ?.addEventListener("click", () => this.closeAccountModal());

        this.accountModalEl?.addEventListener("click", (e) => {
            if (e.target === this.accountModalEl) this.closeAccountModal();
        });

        document
            .getElementById("wk-copy-addr-btn")
            ?.addEventListener("click", () => {
                const { address } = this.callbacks.getCurrentState();
                if (!address) return;
                navigator.clipboard
                    .writeText(address)
                    .then(() => showLog("Address copied to clipboard!", "success"))
                    .catch(() => showLog("Failed to copy address", "error"));
            });

        document
            .getElementById("wk-switch-qms-btn")
            ?.addEventListener("click", async () => {
                try {
                    await ensureInjectedQmsChain();
                    showLog("Switched wallet to QMS Testnet 2 (19480)!", "success");
                } catch (err) {
                    const msg =
                        err instanceof Error ? err.message : "Switch failed";
                    showLog(msg, "error");
                }
            });

        document
            .getElementById("wk-disconnect-btn")
            ?.addEventListener("click", async () => {
                await this.disconnectWallet();
                this.closeAccountModal();
            });

        // Attempt silent Wagmi auto-reconnect if previously connected on QMS
        reconnect(this.wagmiConfig).catch(() => {});
    }

    private setupWagmiWatcher(): void {
        watchAccount(this.wagmiConfig, {
            onChange: (acc) => {
                if (acc.status === "connected" && acc.address && window.ethereum) {
                    const walletClient = createWalletClient({
                        account: acc.address,
                        chain: qmsTestnetChain,
                        transport: custom(window.ethereum),
                    });
                    this.callbacks.onQmsInjectedConnected(
                        acc.address,
                        walletClient,
                        acc.connector?.name || this.activeWalletName,
                    );
                }
            },
        });
    }

    public openConnectModal(): void {
        this.showPkPanel = false;
        this.renderWalletList();
        this.renderRightInfoDefault();
        this.modalEl?.classList.remove("hidden");
    }

    public closeConnectModal(): void {
        this.modalEl?.classList.add("hidden");
    }

    public async openAccountModal(): Promise<void> {
        const { address, connectionType } = this.callbacks.getCurrentState();
        if (!address) {
            this.openConnectModal();
            return;
        }

        const addrEl = document.getElementById("wk-acc-address");
        const balEl = document.getElementById("wk-acc-balance");
        const badgeEl = document.getElementById("wk-acc-provider");
        const explorerEl = document.getElementById(
            "wk-explorer-link",
        ) as HTMLAnchorElement | null;
        const switchBtn = document.getElementById("wk-switch-qms-btn");

        if (addrEl) {
            addrEl.textContent = `${address.slice(0, 6)}...${address.slice(-4)}`;
        }
        if (badgeEl) {
            badgeEl.textContent =
                connectionType === "pk"
                    ? "Session Key · Standard viem"
                    : `${this.activeWalletName} · EIP-6963`;
        }
        if (explorerEl) {
            explorerEl.href = `${QMS_EXPLORER_URL}/address/${address}`;
        }
        switchBtn?.classList.toggle("d-none", connectionType !== "injected");

        if (balEl) balEl.textContent = "Loading QMS...";
        this.accountModalEl?.classList.remove("hidden");

        try {
            const raw = await getQmsPublicClient().getBalance({
                address: address as Address,
            });
            if (balEl) {
                balEl.textContent = `${parseFloat(Number(formatUnits(raw, 18)).toFixed(4))} QMS`;
            }
        } catch {
            if (balEl) balEl.textContent = "0 QMS";
        }
    }

    public closeAccountModal(): void {
        this.accountModalEl?.classList.add("hidden");
    }

    public async disconnectWallet(): Promise<void> {
        try {
            const acc = getAccount(this.wagmiConfig);
            if (acc.isConnected) {
                await disconnect(this.wagmiConfig);
            }
        } catch {
            // Ignore disconnect errors
        }
        this.callbacks.onDisconnected();
    }

    private findDiscoveredProvider(
        wallet: CatalogWallet,
    ): EIP6963ProviderDetail | undefined {
        return this.discovered.find((p) => {
            const rdns = (p.info.rdns || "").toLowerCase();
            const name = (p.info.name || "").toLowerCase();
            return (
                wallet.rdnsHints.some((h) => rdns.includes(h)) ||
                name.includes(wallet.id)
            );
        });
    }

    private renderWalletList(): void {
        const listEl = document.getElementById("wk-wallet-list");
        if (!listEl) return;

        const installedItems: string[] = [];
        const popularItems: string[] = [];
        const usedRdns = new Set<string>();

        // 1. Live EIP-6963 discovered wallets first ("Installed")
        for (const detail of this.discovered) {
            usedRdns.add((detail.info.rdns || "").toLowerCase());
            installedItems.push(`
                <button type="button" class="wk-wallet-row" data-eip6963-uuid="${escapeHtml(detail.info.uuid)}">
                    <img src="${escapeHtml(detail.info.icon)}" alt="${escapeHtml(detail.info.name)}" class="wk-wallet-icon-img" />
                    <span class="wk-wallet-name">${escapeHtml(detail.info.name)}</span>
                    <span class="wk-installed-pill">Installed</span>
                </button>
            `);
        }

        // Legacy window.ethereum fallback if no EIP-6963 provider announced itself
        if (installedItems.length === 0 && window.ethereum) {
            installedItems.push(`
                <button type="button" class="wk-wallet-row" data-legacy-injected="1">
                    <span class="wk-wallet-icon-svg">${POPULAR_WALLETS[0].iconSvg}</span>
                    <span class="wk-wallet-name">Browser Wallet</span>
                    <span class="wk-installed-pill">Detected</span>
                </button>
            `);
        }

        // 2. Popular EVM wallets catalog
        for (const w of POPULAR_WALLETS) {
            const matched = this.findDiscoveredProvider(w);
            if (matched && usedRdns.has((matched.info.rdns || "").toLowerCase())) {
                continue;
            }
            popularItems.push(`
                <button type="button" class="wk-wallet-row" data-catalog-id="${w.id}">
                    <span class="wk-wallet-icon-svg">${w.iconSvg}</span>
                    <span class="wk-wallet-name">${escapeHtml(w.name)}</span>
                    <span class="wk-arrow-icon material-icons-round">chevron_right</span>
                </button>
            `);
        }

        listEl.innerHTML = `
            ${
                installedItems.length > 0
                    ? `<div class="wk-group-label">Installed</div>${installedItems.join("")}`
                    : ""
            }
            <div class="wk-group-label">Popular Wallets</div>
            ${popularItems.join("")}
            <div class="wk-group-sep"></div>
            <div class="wk-group-label">Testnet Developer</div>
            <button type="button" class="wk-wallet-row ${this.showPkPanel ? "active" : ""}" id="wk-dev-pk-btn">
                <span class="wk-dev-icon-box"><span class="material-icons-round">vpn_key</span></span>
                <span class="wk-wallet-name">Session Key</span>
                <span class="wk-dev-tag">viem</span>
            </button>
        `;

        // Bind EIP-6963 wallet rows
        listEl
            .querySelectorAll<HTMLButtonElement>("[data-eip6963-uuid]")
            .forEach((btn) => {
                btn.addEventListener("click", () => {
                    const uuid = btn.dataset.eip6963Uuid;
                    const found = this.discovered.find(
                        (d) => d.info.uuid === uuid,
                    );
                    if (found) {
                        this.connectWithProvider(
                            found.provider as unknown as Eip1193Provider,
                            found.info.name,
                            found.info.icon,
                        );
                    }
                });
            });

        // Bind legacy injected row
        listEl
            .querySelector<HTMLButtonElement>("[data-legacy-injected]")
            ?.addEventListener("click", () => {
                if (window.ethereum) {
                    this.connectWithProvider(
                        window.ethereum,
                        "Browser Wallet",
                    );
                }
            });

        // Bind catalog wallet rows
        listEl
            .querySelectorAll<HTMLButtonElement>("[data-catalog-id]")
            .forEach((btn) => {
                btn.addEventListener("click", () => {
                    const w = POPULAR_WALLETS.find(
                        (x) => x.id === btn.dataset.catalogId,
                    );
                    if (!w) return;
                    const matched = this.findDiscoveredProvider(w);
                    if (matched) {
                        this.connectWithProvider(
                            matched.provider as unknown as Eip1193Provider,
                            matched.info.name,
                            matched.info.icon,
                        );
                    } else if (window.ethereum && w.id === "metamask") {
                        this.connectWithProvider(window.ethereum, w.name);
                    } else {
                        this.renderInstallGuide(w);
                    }
                });
            });

        // Bind Testnet Session Key panel toggle
        document
            .getElementById("wk-dev-pk-btn")
            ?.addEventListener("click", () => {
                this.showPkPanel = true;
                this.renderSessionKeyPane();
            });
    }

    private async connectWithProvider(
        provider: Eip1193Provider,
        walletName: string,
        iconUrl?: string,
    ): Promise<void> {
        this.renderConnectingPane(walletName, iconUrl);

        try {
            const accounts = (await provider.request({
                method: "eth_requestAccounts",
            })) as Address[];

            if (!accounts || accounts.length === 0) {
                throw new Error("Connection rejected by wallet.");
            }

            // Ensure wallet is switched to QMS Testnet 2 (Chain ID 19480)
            const chainIdHex = `0x${QMS_CHAIN_ID.toString(16)}`;
            try {
                await provider.request({
                    method: "wallet_switchEthereumChain",
                    params: [{ chainId: chainIdHex }],
                });
            } catch (switchErr: unknown) {
                const code = (switchErr as { code?: number })?.code;
                if (code === 4902) {
                    await provider.request({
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
                }
            }

            // Also sync wagmi core state when using injected connector
            try {
                await connect(this.wagmiConfig, {
                    connector: injected({
                        target: () => ({
                            id: walletName.toLowerCase().replace(/\s+/g, "-"),
                            name: walletName,
                            provider: provider as unknown as never,
                        }),
                    }),
                });
            } catch {
                // Direct viem client below still succeeds cleanly
            }

            const address = accounts[0];
            const walletClient = createWalletClient({
                account: address,
                chain: qmsTestnetChain,
                transport: custom(provider),
            });

            this.activeWalletName = walletName;
            this.callbacks.onQmsInjectedConnected(
                address,
                walletClient,
                walletName,
            );
            this.closeConnectModal();
            showLog(`Connected ${walletName} on QMS Testnet 2!`, "success");
        } catch (err: unknown) {
            const msg =
                err instanceof Error
                    ? err.message
                    : "Wallet connection was cancelled.";
            this.renderErrorPane(walletName, msg, () =>
                this.connectWithProvider(provider, walletName, iconUrl),
            );
        }
    }

    private renderRightInfoDefault(): void {
        const pane = document.getElementById("wk-right-pane");
        if (!pane) return;
        pane.innerHTML = `
            <div class="wk-info-pane">
                <h4>What is a Wallet?</h4>
                <div class="wk-info-item">
                    <div class="wk-info-badge">
                        <span class="material-icons-round">account_balance_wallet</span>
                    </div>
                    <div>
                        <strong>A Home for your Digital Assets</strong>
                        <p>Wallets let you send, receive, swap, and provide concentrated liquidity on QMS Network Testnet 2.</p>
                    </div>
                </div>
                <div class="wk-info-item">
                    <div class="wk-info-badge">
                        <span class="material-icons-round">verified_user</span>
                    </div>
                    <div>
                        <strong>Standard EVM · Chain ID 19480</strong>
                        <p>Powered by <code>@wagmi/core</code> + EIP-6963 discovery and standard <code>viem</code>. Auto-adds QMS Testnet 2 on connect.</p>
                    </div>
                </div>
                <div class="wk-info-footer">
                    <span class="wk-chain-pill">
                        <img src="/token-logo/qms.svg" alt="QMS" class="wk-chain-logo" />
                        QMS Testnet 2 · 19480
                    </span>
                </div>
            </div>
        `;
    }

    private renderConnectingPane(walletName: string, iconUrl?: string): void {
        const pane = document.getElementById("wk-right-pane");
        if (!pane) return;
        pane.innerHTML = `
            <div class="wk-state-pane">
                <div class="wk-connecting-ring">
                    ${
                        iconUrl
                            ? `<img src="${escapeHtml(iconUrl)}" alt="${escapeHtml(walletName)}" class="wk-state-icon" />`
                            : `<span class="material-icons-round" style="font-size:32px;color:var(--brand-gold)">account_balance_wallet</span>`
                    }
                </div>
                <h4>Opening ${escapeHtml(walletName)}...</h4>
                <p>Confirm the connection request and approve switching to <strong>QMS Testnet 2 (19480)</strong> in your wallet extension.</p>
            </div>
        `;
    }

    private renderInstallGuide(w: CatalogWallet): void {
        const pane = document.getElementById("wk-right-pane");
        if (!pane) return;
        pane.innerHTML = `
            <div class="wk-state-pane">
                <div class="wk-state-svg">${w.iconSvg}</div>
                <h4>${escapeHtml(w.name)} Not Detected</h4>
                <p>Install the ${escapeHtml(w.name)} browser extension to connect directly to Rift DEX on QMS Network, or use the Burner / Session Key option for instant testnet QA.</p>
                <div class="wk-state-actions">
                    <a href="${w.installUrl}" target="_blank" rel="noopener noreferrer" class="primary-btn glass-btn">
                        Get ${escapeHtml(w.name)}
                    </a>
                    <button type="button" id="wk-back-info-btn" class="secondary-btn glass-btn">Back</button>
                </div>
            </div>
        `;
        document
            .getElementById("wk-back-info-btn")
            ?.addEventListener("click", () => this.renderRightInfoDefault());
    }

    private renderErrorPane(
        walletName: string,
        message: string,
        retry: () => void,
    ): void {
        const pane = document.getElementById("wk-right-pane");
        if (!pane) return;
        pane.innerHTML = `
            <div class="wk-state-pane">
                <div class="wk-error-circle">
                    <span class="material-icons-round">error_outline</span>
                </div>
                <h4>${escapeHtml(walletName)} Cancelled</h4>
                <p>${escapeHtml(message)}</p>
                <div class="wk-state-actions">
                    <button type="button" id="wk-retry-connect-btn" class="primary-btn glass-btn">Retry</button>
                    <button type="button" id="wk-back-info-btn" class="secondary-btn glass-btn">Back</button>
                </div>
            </div>
        `;
        document
            .getElementById("wk-retry-connect-btn")
            ?.addEventListener("click", retry);
        document
            .getElementById("wk-back-info-btn")
            ?.addEventListener("click", () => this.renderRightInfoDefault());
    }

    private renderSessionKeyPane(): void {
        const pane = document.getElementById("wk-right-pane");
        if (!pane) return;
        pane.innerHTML = `
            <div class="wk-pk-pane">
                <h4>Testnet Session Key (Standard viem)</h4>
                <p>Use an ephemeral burner key for rapid QMS Testnet 2 testing without an extension. Keys remain strictly in your local browser session.</p>
                <div class="pk-input-wrapper">
                    <input type="password" id="wk-pk-input" placeholder="0x..." autocomplete="off" spellcheck="false" class="glass-input mono-num w-full pk-field-padded" />
                    <button type="button" id="wk-pk-eye" class="pk-eye-btn" aria-label="Toggle visibility">
                        <span class="material-icons-round" style="font-size:18px">visibility</span>
                    </button>
                </div>
                <div class="wk-pk-actions">
                    <button type="button" id="wk-pk-gen" class="secondary-btn glass-btn">
                        <span class="material-icons-round" style="font-size:16px">key</span>
                        Generate
                    </button>
                    <button type="button" id="wk-pk-submit" class="primary-btn glass-btn">
                        <span class="material-icons-round" style="font-size:16px">bolt</span>
                        Connect
                    </button>
                </div>
            </div>
        `;

        const pkInput = document.getElementById("wk-pk-input") as HTMLInputElement;
        const eyeBtn = document.getElementById("wk-pk-eye");
        eyeBtn?.addEventListener("click", () => {
            const hidden = pkInput.type === "password";
            pkInput.type = hidden ? "text" : "password";
            const icon = eyeBtn.querySelector(".material-icons-round");
            if (icon) icon.textContent = hidden ? "visibility_off" : "visibility";
        });

        document.getElementById("wk-pk-gen")?.addEventListener("click", () => {
            pkInput.value = generatePrivateKey();
            showLog("Testnet session key generated.", "success");
        });

        document
            .getElementById("wk-pk-submit")
            ?.addEventListener("click", async () => {
                const val = pkInput.value.trim();
                if (!val) {
                    showLog("Enter or generate a testnet private key.", "error");
                    return;
                }
                await this.callbacks.onQmsPkConnectRequested(val);
                this.closeConnectModal();
            });
    }
}
