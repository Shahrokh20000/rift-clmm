// ============================================================================
// advancedTerminal.ts — Kuru.io-Inspired Pro Trading Terminal (QMS Network)
// ============================================================================
// Pure HTML + CSS + TypeScript (zero React!).
// Wired directly to standard viem for QMS Testnet 2 (Chain ID 19480):
//   - Official SVG Token Logos across ticker, pair dropdown, order ticket & balances
//   - Pro TradingView Chart (0 indicators active by default, logical-coordinate
//     drawing engine with Trendline/Ray/HLine/Channel/Fib/Rect/Measure/Text +
//     Magnet Snap + Undo/Redo + Visibility + PNG Snapshot + %/log/auto + Live Clock)
//   - Curated pair guard ("Custom pairs are not supported yet")
//   - Orderbook (Coming Soon) | Live Pool Trades
//   - Buy/Sell execution panel: Market (QMS V3 Swap) | Limit & Scale (Coming Soon)
//   - Bottom Portfolio Panel + Responsive Mobile Switcher + Live QMS Block Ticker

import { formatUnits, maxUint256, parseUnits, type Address } from "viem";
import {
    QMS_CONTRACTS,
    QMS_CURATED_PAIRS,
    QMS_EXPLORER_URL,
    QMS_FAUCET_URL,
    QMS_NATIVE_SENTINEL,
    QMS_TOKENS,
    findCuratedPairById,
    isPlaceholderAddress,
    isQmsContractsConfigured,
    type CuratedMarketPair,
} from "../config/qmsContracts";
import { renderTokenLogoHtml } from "../config/tokenLogos";
import {
    fetchLiveMarkets,
    loadChartFeed,
    triggerCloudflareSync,
    type ChartTimeframe,
    type FeedSource,
    type PoolTradeTick,
} from "../services/chartFeed";
import {
    AdvancedChartController,
    type DrawingTool,
    type IndicatorFlags,
} from "./advancedChart";
import {
    getQmsPublicClient,
    type AnyPublicClient,
    type AnyWalletClient,
} from "../assets/clients";
import { balanceOf } from "../assets/balance";
import { approve, checkAllowance } from "../assets/Approve";
import { exactInput, getBestQuoteForInput } from "../assets/contract-swap";
import { showLog } from "../assets/log";

export interface AdvancedTradeRecord {
    id: string;
    timestamp: number;
    pair: string;
    side: "buy" | "sell";
    amountIn: string;
    symbolIn: string;
    amountOut: string;
    symbolOut: string;
    price: string;
    txHash: string;
}

export interface AdvancedTerminalHooks {
    getWalletState: () => {
        isConnected: boolean;
        address: Address | null;
        walletClient: AnyWalletClient | null;
        publicClient: AnyPublicClient;
    };
    openConnectModal: () => void;
    openSettingsModal: () => void;
    getSlippagePct: () => number;
    getDeadlineMins: () => number;
    navigateToPositions: () => void;
    onTradeExecuted: () => Promise<void>;
}

interface CustomPairState {
    id: string;
    baseSymbol: string;
    quoteSymbol: string;
    baseAddress: string;
    quoteAddress: string;
    baseDecimals: number;
    quoteDecimals: number;
    fee: number;
    isCustom: true;
}

type ActiveMarket =
    | (CuratedMarketPair & { isCustom?: false })
    | CustomPairState;

const TRADE_HISTORY_KEY = `rift_qms_adv_trades_${QMS_CONTRACTS.factory.slice(0, 10).toLowerCase()}`;

const formatUsdCompact = (num: number): string => {
    if (!Number.isFinite(num) || num <= 0) return "$0.00";
    if (num >= 1_000_000_000) return `$${(num / 1_000_000_000).toFixed(2)}B`;
    if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`;
    if (num >= 1_000) return `$${(num / 1_000).toFixed(1)}K`;
    if (num < 0.01) return `$${num.toFixed(4)}`;
    return `$${num.toFixed(2)}`;
};

const formatTokenNum = (val: number, maxDecimals = 6): string => {
    if (!Number.isFinite(val) || val === 0) return "0";
    if (val >= 1000) {
        return val.toLocaleString(undefined, { maximumFractionDigits: 2 });
    }
    return parseFloat(val.toFixed(maxDecimals)).toString();
};

const escapeHtml = (str: string): string =>
    (str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

export class AdvancedTerminalController {
    private hooks: AdvancedTerminalHooks;
    private chartCtrl: AdvancedChartController | null = null;

    private activeMarket: ActiveMarket = QMS_CURATED_PAIRS[0];
    private activeTimeframe: ChartTimeframe = "1h";
    private activeSide: "buy" | "sell" = "buy";
    private activeOrderType: "market" | "limit" | "scale" = "market";
    private activeRightTab: "orderbook" | "trades" = "orderbook";
    private activeBottomTab: "balances" | "open-orders" | "history" | "positions" = "balances";
    private activeChartPaneTab: "chart" | "details" = "chart";

    private lastPrice = QMS_CURATED_PAIRS[0].previewPrice;
    private lastSource: FeedSource = "preview";
    private recentPoolTrades: PoolTradeTick[] = [];
    private balancesMap: Record<string, bigint> = {};
    private blockTimer: ReturnType<typeof setInterval> | null = null;
    private clockTimer: ReturnType<typeof setInterval> | null = null;
    private initialized = false;
    private quoteSeq = 0;
    private latestQuoteOut = 0;

    constructor(hooks: AdvancedTerminalHooks) {
        this.hooks = hooks;
    }

    public mount(): void {
        if (this.initialized) {
            this.chartCtrl?.resizeNow();
            this.refreshBalances();
            this.refreshLiveBlock();
            return;
        }
        this.initialized = true;

        const chartHost = document.getElementById("adv-tv-chart");
        const overlaySvg = document.getElementById(
            "adv-draw-overlay",
        ) as unknown as SVGSVGElement | null;
        const legendEl = document.getElementById("adv-chart-legend");
        const selBarEl = document.getElementById("adv-selection-bar");

        if (chartHost && overlaySvg && legendEl) {
            this.chartCtrl = new AdvancedChartController(
                chartHost,
                overlaySvg,
                legendEl,
                selBarEl,
            );
            this.chartCtrl.onToolChanged = (tool) => {
                this.highlightDrawingToolBtn(tool);
            };
            this.chartCtrl.onDrawingsChanged = (_count, canUndo, canRedo) => {
                const undoBtn = document.getElementById(
                    "adv-undo-draw-btn",
                ) as HTMLButtonElement | null;
                const redoBtn = document.getElementById(
                    "adv-redo-draw-btn",
                ) as HTMLButtonElement | null;
                if (undoBtn) undoBtn.disabled = !canUndo;
                if (redoBtn) redoBtn.disabled = !canRedo;
            };
            this.chartCtrl.init();
        }

        this.renderMarketTickerStrip();
        this.renderPairDropdownMenu();
        this.bindEvents();
        this.syncOrderPanelUI();
        this.selectMarket(QMS_CURATED_PAIRS[0]);
        this.refreshLiveMarketStats();
        this.refreshBalances();
        this.refreshLiveBlock();
        this.startChartClock();
        this.renderTradeHistory();
        this.renderBottomTab("balances");

        this.blockTimer = setInterval(() => {
            const view = document.getElementById("view-advanced");
            if (view && !view.classList.contains("d-none")) {
                this.refreshLiveBlock();
                this.refreshLiveMarketStats();
            }
        }, 12_000);
    }

    private async refreshLiveMarketStats(): Promise<void> {
        const markets = await fetchLiveMarkets();
        if (markets.length === 0) return;
        for (const m of markets) {
            const target = QMS_CURATED_PAIRS.find((p) => p.id === m.id);
            if (!target) continue;
            if (m.price > 0) target.previewPrice = m.price;
            target.previewChange24h = m.change24hPct;
            target.previewVolume24h = m.volume24hUsd;
        }
        this.renderMarketTickerStrip();
        this.renderPairDropdownMenu();
        this.renderBalancesTable();
    }

    public onWalletChanged(): void {
        this.syncOrderPanelUI();
        this.refreshBalances();
    }

    public onVisibilityShown(): void {
        setTimeout(() => {
            this.chartCtrl?.resizeNow();
        }, 50);
        this.refreshBalances();
        this.refreshLiveBlock();
    }

    private startChartClock(): void {
        const updateClock = () => {
            const el = document.getElementById("adv-chart-clock");
            if (!el) return;
            const now = new Date();
            const hh = String(now.getHours()).padStart(2, "0");
            const mm = String(now.getMinutes()).padStart(2, "0");
            const ss = String(now.getSeconds()).padStart(2, "0");
            const tzOff = -now.getTimezoneOffset();
            const sign = tzOff >= 0 ? "+" : "-";
            const tzH = Math.floor(Math.abs(tzOff) / 60);
            const tzM = Math.abs(tzOff) % 60;
            const tzStr = tzM > 0 ? `${sign}${tzH}:${String(tzM).padStart(2, "0")}` : `${sign}${tzH}`;
            el.textContent = `${hh}:${mm}:${ss} (UTC${tzStr})`;
        };
        updateClock();
        this.clockTimer = setInterval(updateClock, 1000);
    }

    private highlightDrawingToolBtn(tool: DrawingTool): void {
        document
            .querySelectorAll<HTMLButtonElement>(".adv-draw-tool-btn[data-tool]")
            .forEach((b) => {
                const t = b.dataset.tool;
                if (t && t !== "clear" && t !== "magnet" && t !== "visibility") {
                    b.classList.toggle("active", t === tool);
                }
            });
    }

    private getTokenColor(symbol: string): string {
        const found = QMS_TOKENS.find(
            (t) => t.symbol.toLowerCase() === symbol.toLowerCase(),
        );
        return found?.color || "linear-gradient(135deg, #b91c3c 0%, #6b1024 100%)";
    }

    private renderMarketTickerStrip(): void {
        const strip = document.getElementById("adv-ticker-chips");
        if (!strip) return;

        const chips = QMS_CURATED_PAIRS.map((p) => {
            const up = p.previewChange24h >= 0;
            const active = this.activeMarket.id === p.id ? "active" : "";
            return `
                <button type="button" class="adv-ticker-chip ${active}" data-pair-id="${p.id}">
                    <span class="adv-chip-dot" style="background:${this.getTokenColor(p.baseSymbol)}">
                        ${renderTokenLogoHtml(p.baseSymbol)}
                    </span>
                    <span class="adv-chip-sym">${p.baseSymbol}</span>
                    <span class="adv-chip-price mono-num">$${p.previewPrice.toFixed(p.pricePrecision)}</span>
                    <span class="adv-chip-chg mono-num ${up ? "adv-up" : "adv-down"}">${up ? "+" : ""}${p.previewChange24h.toFixed(2)}%</span>
                </button>
            `;
        }).join("");

        const customActive = this.activeMarket.isCustom ? "active" : "";
        strip.innerHTML =
            chips +
            `<button type="button" id="adv-open-custom-pair-btn" class="adv-ticker-chip adv-ticker-chip-custom ${customActive}" title="Inspect or swap a non-curated custom pair">
                <span class="material-icons-round" style="font-size:14px">tune</span>
                <span>Custom Pair</span>
            </button>`;

        strip.querySelectorAll<HTMLButtonElement>("[data-pair-id]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const pair = findCuratedPairById(btn.dataset.pairId || "");
                if (pair) this.selectMarket(pair);
            });
        });

        document
            .getElementById("adv-open-custom-pair-btn")
            ?.addEventListener("click", () => this.openCustomPairModal());
    }

    private renderPairDropdownMenu(): void {
        const menu = document.getElementById("adv-pair-dropdown");
        if (!menu) return;

        const rows = QMS_CURATED_PAIRS.map((p) => {
            const up = p.previewChange24h >= 0;
            return `
                <button type="button" class="adv-pair-option ${this.activeMarket.id === p.id ? "active" : ""}" data-pair-id="${p.id}">
                    <div class="adv-pair-opt-left">
                        <span class="adv-chip-dot adv-chip-dot-md" style="background:${this.getTokenColor(p.baseSymbol)}">
                            ${renderTokenLogoHtml(p.baseSymbol)}
                        </span>
                        <div>
                            <div class="adv-pair-opt-name">${p.baseSymbol} / ${p.quoteSymbol}</div>
                            <div class="adv-pair-opt-sub">V3 • ${p.fee / 10000}% · Curated</div>
                        </div>
                    </div>
                    <div class="adv-pair-opt-right mono-num">
                        <div>$${p.previewPrice.toFixed(p.pricePrecision)}</div>
                        <div class="${up ? "adv-up" : "adv-down"}">${up ? "+" : ""}${p.previewChange24h.toFixed(2)}%</div>
                    </div>
                </button>
            `;
        }).join("");

        menu.innerHTML = `
            <div class="adv-pair-menu-head">Curated QMS Markets (Chart Indexed)</div>
            ${rows}
            <div class="adv-pair-menu-sep"></div>
            <button type="button" class="adv-pair-option adv-pair-opt-custom" id="adv-menu-custom-pair">
                <div class="adv-pair-opt-left">
                    <span class="material-icons-round" style="font-size:18px;color:var(--brand-gold)">add_circle_outline</span>
                    <div>
                        <div class="adv-pair-opt-name">Load Custom Pair</div>
                        <div class="adv-pair-opt-sub">Swap supported · Chart unsupported</div>
                    </div>
                </div>
            </button>
        `;

        menu.querySelectorAll<HTMLButtonElement>("[data-pair-id]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const pair = findCuratedPairById(btn.dataset.pairId || "");
                if (pair) this.selectMarket(pair);
                menu.classList.add("hidden");
            });
        });

        document
            .getElementById("adv-menu-custom-pair")
            ?.addEventListener("click", () => {
                menu.classList.add("hidden");
                this.openCustomPairModal();
            });
    }

    private bindEvents(): void {
        // Pair selector dropdown
        const pairBtn = document.getElementById("adv-pair-selector-btn");
        const pairMenu = document.getElementById("adv-pair-dropdown");
        pairBtn?.addEventListener("click", (e) => {
            e.stopPropagation();
            pairMenu?.classList.toggle("hidden");
        });
        document.addEventListener("click", (e) => {
            if (
                pairMenu &&
                !pairMenu.contains(e.target as Node) &&
                e.target !== pairBtn
            ) {
                pairMenu.classList.add("hidden");
            }
        });

        // Chart | Details tabs
        document.querySelectorAll<HTMLButtonElement>(".adv-chart-pane-tab").forEach((btn) => {
            btn.addEventListener("click", () => {
                const tab = (btn.dataset.tab as "chart" | "details") || "chart";
                this.activeChartPaneTab = tab;
                document
                    .querySelectorAll(".adv-chart-pane-tab")
                    .forEach((b) => b.classList.toggle("active", b === btn));
                document
                    .getElementById("adv-chart-canvas-wrap")
                    ?.classList.toggle("d-none", tab !== "chart");
                document
                    .getElementById("adv-pair-details-pane")
                    ?.classList.toggle("d-none", tab !== "details");
                if (tab === "chart") this.chartCtrl?.resizeNow();
            });
        });

        // Timeframes
        document.querySelectorAll<HTMLButtonElement>(".adv-tf-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                const tf = (btn.dataset.tf as ChartTimeframe) || "1h";
                this.activeTimeframe = tf;
                document
                    .querySelectorAll(".adv-tf-btn")
                    .forEach((b) => b.classList.toggle("active", b === btn));
                this.loadCurrentMarketChart();
            });
        });

        // Chart styles (Candles / Area / Line)
        const styleBtns = [
            { id: "adv-style-candles", style: "candles" as const },
            { id: "adv-style-area", style: "area" as const },
            { id: "adv-style-line", style: "line" as const },
        ];
        styleBtns.forEach(({ id, style }) => {
            document.getElementById(id)?.addEventListener("click", () => {
                styleBtns.forEach((s) =>
                    document
                        .getElementById(s.id)
                        ?.classList.toggle("active", s.id === id),
                );
                this.chartCtrl?.setChartStyle(style);
            });
        });

        // Indicators dropdown (ALL unchecked by default!)
        const indBtn = document.getElementById("adv-indicators-btn");
        const indMenu = document.getElementById("adv-indicators-menu");
        const indCountEl = document.getElementById("adv-ind-count");
        indBtn?.addEventListener("click", (e) => {
            e.stopPropagation();
            indMenu?.classList.toggle("hidden");
        });
        document.addEventListener("click", (e) => {
            if (
                indMenu &&
                !indMenu.contains(e.target as Node) &&
                e.target !== indBtn
            ) {
                indMenu.classList.add("hidden");
            }
        });

        document.querySelectorAll<HTMLInputElement>(".adv-ind-checkbox").forEach((cb) => {
            cb.addEventListener("change", () => {
                const key = cb.dataset.ind as keyof IndicatorFlags | undefined;
                if (key && this.chartCtrl) {
                    this.chartCtrl.toggleIndicator(key);
                    const count = this.chartCtrl.getActiveIndicatorCount();
                    if (indCountEl) {
                        indCountEl.textContent = count > 0 ? String(count) : "";
                        indCountEl.classList.toggle("d-none", count === 0);
                    }
                }
            });
        });

        // Undo / Redo / Snapshot / Reset Zoom / Fullscreen
        document.getElementById("adv-undo-draw-btn")?.addEventListener("click", () => {
            this.chartCtrl?.undoDrawing();
        });
        document.getElementById("adv-redo-draw-btn")?.addEventListener("click", () => {
            this.chartCtrl?.redoDrawing();
        });
        document.getElementById("adv-snapshot-btn")?.addEventListener("click", () => {
            this.chartCtrl?.downloadSnapshot();
            showLog("Exported chart PNG snapshot.", "success");
        });
        document.getElementById("adv-reset-zoom-btn")?.addEventListener("click", () => {
            this.chartCtrl?.fitContent();
        });
        document.getElementById("adv-fullscreen-btn")?.addEventListener("click", () => {
            const chartCard = document.getElementById("adv-chart-section");
            if (!chartCard) return;
            if (!document.fullscreenElement) {
                chartCard.requestFullscreen?.().catch(() => {});
            } else {
                document.exitFullscreen?.().catch(() => {});
            }
        });

        // Bottom chart bar range presets + % / log / auto
        document.querySelectorAll<HTMLButtonElement>(".adv-range-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                const bars = Number(btn.dataset.bars || "100");
                document
                    .querySelectorAll(".adv-range-btn")
                    .forEach((b) => b.classList.toggle("active", b === btn));
                this.chartCtrl?.setVisibleBarsPreset(bars);
            });
        });

        const pctScaleBtn = document.getElementById("adv-scale-pct");
        const logScaleBtn = document.getElementById("adv-scale-log");
        pctScaleBtn?.addEventListener("click", () => {
            const mode = this.chartCtrl?.setScaleMode("percent") ?? "normal";
            pctScaleBtn.classList.toggle("active", mode === "percent");
            logScaleBtn?.classList.toggle("active", mode === "log");
        });
        logScaleBtn?.addEventListener("click", () => {
            const mode = this.chartCtrl?.setScaleMode("log") ?? "normal";
            logScaleBtn.classList.toggle("active", mode === "log");
            pctScaleBtn?.classList.toggle("active", mode === "percent");
        });
        document.getElementById("adv-scale-auto")?.addEventListener("click", (e) => {
            const isAuto = this.chartCtrl?.toggleAutoScale() ?? true;
            (e.currentTarget as HTMLElement).classList.toggle("active", isAuto);
        });

        // Left vertical Drawing Toolbar
        document.querySelectorAll<HTMLButtonElement>(".adv-draw-tool-btn").forEach((btn) => {
            btn.addEventListener("click", () => {
                const tool = btn.dataset.tool;
                if (tool === "clear") {
                    this.chartCtrl?.clearDrawings();
                    showLog("Cleared chart drawings (Ctrl+Z to undo).", "info");
                    return;
                }
                if (tool === "magnet") {
                    const enabled = this.chartCtrl?.toggleMagnet() ?? false;
                    btn.classList.toggle("active", enabled);
                    showLog(
                        enabled ? "OHLC Magnet Snap ON" : "OHLC Magnet Snap OFF",
                        "info",
                    );
                    return;
                }
                if (tool === "visibility") {
                    const visible =
                        this.chartCtrl?.toggleDrawingsVisibility() ?? true;
                    btn.classList.toggle("active", !visible);
                    const icon = btn.querySelector(".material-icons-round");
                    if (icon) {
                        icon.textContent = visible
                            ? "visibility"
                            : "visibility_off";
                    }
                    return;
                }
                if (
                    tool === "crosshair" ||
                    tool === "trendline" ||
                    tool === "ray" ||
                    tool === "hline" ||
                    tool === "channel" ||
                    tool === "fib" ||
                    tool === "rect" ||
                    tool === "measure" ||
                    tool === "text"
                ) {
                    this.highlightDrawingToolBtn(tool);
                    this.chartCtrl?.setDrawingTool(tool);
                }
            });
        });

        // Back to curated pair CTA inside unsupported custom pair overlay
        document
            .getElementById("adv-back-curated-btn")
            ?.addEventListener("click", () => {
                this.selectMarket(QMS_CURATED_PAIRS[0]);
            });

        // Orderbook | Trades tabs
        document.querySelectorAll<HTMLButtonElement>(".adv-mid-tab").forEach((btn) => {
            btn.addEventListener("click", () => {
                const tab = (btn.dataset.tab as "orderbook" | "trades") || "orderbook";
                this.activeRightTab = tab;
                document
                    .querySelectorAll(".adv-mid-tab")
                    .forEach((b) => b.classList.toggle("active", b === btn));
                document
                    .getElementById("adv-pane-orderbook")
                    ?.classList.toggle("d-none", tab !== "orderbook");
                document
                    .getElementById("adv-pane-trades")
                    ?.classList.toggle("d-none", tab !== "trades");
            });
        });

        // Buy | Sell buttons
        document.getElementById("adv-side-buy")?.addEventListener("click", () => {
            this.activeSide = "buy";
            this.syncOrderPanelUI();
            this.updateOrderEstimate();
        });
        document.getElementById("adv-side-sell")?.addEventListener("click", () => {
            this.activeSide = "sell";
            this.syncOrderPanelUI();
            this.updateOrderEstimate();
        });

        // Market | Limit | Scale tabs
        document.querySelectorAll<HTMLButtonElement>(".adv-order-type-tab").forEach((btn) => {
            btn.addEventListener("click", () => {
                const mode =
                    (btn.dataset.orderType as "market" | "limit" | "scale") ||
                    "market";
                this.activeOrderType = mode;
                this.syncOrderPanelUI();
            });
        });
        document
            .getElementById("adv-switch-to-market-btn")
            ?.addEventListener("click", () => {
                this.activeOrderType = "market";
                this.syncOrderPanelUI();
            });

        // Order amount & percentage slider
        const amountInput = document.getElementById(
            "adv-order-amount",
        ) as HTMLInputElement | null;
        const pctSlider = document.getElementById(
            "adv-pct-slider",
        ) as HTMLInputElement | null;
        const pctReadout = document.getElementById("adv-pct-readout");

        amountInput?.addEventListener("input", () => {
            this.updateOrderEstimate();
        });

        pctSlider?.addEventListener("input", () => {
            const pct = Number(pctSlider.value || "0");
            if (pctReadout) pctReadout.textContent = `${pct} %`;
            const avail = this.getAvailableInputBalance();
            if (avail > 0 && amountInput) {
                const fill = (avail * pct) / 100;
                amountInput.value =
                    pct === 0 ? "" : formatTokenNum(fill, 6);
                this.updateOrderEstimate();
            }
        });

        document.querySelectorAll<HTMLButtonElement>(".adv-pct-tick").forEach((btn) => {
            btn.addEventListener("click", () => {
                const pct = Number(btn.dataset.pct || "0");
                if (pctSlider) pctSlider.value = String(pct);
                if (pctReadout) pctReadout.textContent = `${pct} %`;
                const avail = this.getAvailableInputBalance();
                if (avail > 0 && amountInput) {
                    amountInput.value =
                        pct === 0
                            ? ""
                            : formatTokenNum((avail * pct) / 100, 6);
                    this.updateOrderEstimate();
                }
            });
        });

        // Slippage link opens global settings modal
        document
            .getElementById("adv-slippage-trigger")
            ?.addEventListener("click", () => {
                this.hooks.openSettingsModal();
            });

        // Execute Market Order button
        document
            .getElementById("adv-submit-order-btn")
            ?.addEventListener("click", () => this.executeMarketOrder());

        // Bottom portfolio tabs
        document.querySelectorAll<HTMLButtonElement>(".adv-bottom-tab").forEach((btn) => {
            btn.addEventListener("click", () => {
                const tab =
                    (btn.dataset.btab as
                        | "balances"
                        | "open-orders"
                        | "history"
                        | "positions") || "balances";
                this.renderBottomTab(tab);
            });
        });

        document
            .getElementById("adv-go-pool-positions-btn")
            ?.addEventListener("click", () => {
                this.hooks.navigateToPositions();
            });

        // Custom Pair Modal events
        document
            .getElementById("close-custom-pair-modal")
            ?.addEventListener("click", () => {
                document
                    .getElementById("custom-pair-modal")
                    ?.classList.add("hidden");
            });
        document
            .getElementById("confirm-custom-pair-btn")
            ?.addEventListener("click", () => this.applyCustomPairFromModal());
    }

    private openCustomPairModal(): void {
        const modal = document.getElementById("custom-pair-modal");
        modal?.classList.remove("hidden");
    }

    private applyCustomPairFromModal(): void {
        const baseSymInput = document.getElementById(
            "custom-base-symbol",
        ) as HTMLInputElement | null;
        const baseAddrInput = document.getElementById(
            "custom-base-address",
        ) as HTMLInputElement | null;
        const quoteSymInput = document.getElementById(
            "custom-quote-symbol",
        ) as HTMLInputElement | null;
        const quoteAddrInput = document.getElementById(
            "custom-quote-address",
        ) as HTMLInputElement | null;

        const baseSymbol = (baseSymInput?.value.trim() || "CUSTOM").toUpperCase();
        const quoteSymbol = (quoteSymInput?.value.trim() || "USDC").toUpperCase();
        const baseAddress =
            baseAddrInput?.value.trim() ||
            "0x0000000000000000000000000000000000000099";
        const quoteAddress =
            quoteAddrInput?.value.trim() ||
            QMS_TOKENS.find((t) => t.symbol === "USDC")?.address ||
            "0x0000000000000000000000000000000000000001";

        const customMarket: CustomPairState = {
            id: `${baseSymbol}-${quoteSymbol}-CUSTOM`,
            baseSymbol,
            quoteSymbol,
            baseAddress,
            quoteAddress,
            baseDecimals: 18,
            quoteDecimals: 6,
            fee: 3000,
            isCustom: true,
        };

        document.getElementById("custom-pair-modal")?.classList.add("hidden");
        this.selectMarket(customMarket);
    }

    private selectMarket(market: ActiveMarket): void {
        this.activeMarket = market;
        this.renderMarketTickerStrip();
        this.renderPairDropdownMenu();

        const pairTitleEl = document.getElementById("adv-active-pair-label");
        const pairBadgeEl = document.getElementById("adv-active-pair-icon");
        const feeEl = document.getElementById("adv-stat-fee");

        if (pairTitleEl) {
            pairTitleEl.textContent = `${market.baseSymbol} / ${market.quoteSymbol}`;
        }
        if (pairBadgeEl) {
            pairBadgeEl.style.background = this.getTokenColor(market.baseSymbol);
            pairBadgeEl.innerHTML = renderTokenLogoHtml(market.baseSymbol);
        }
        if (feeEl) {
            feeEl.textContent = `${(market.fee / 10000).toFixed(2)}%`;
        }

        // Immediately sync Trades column headers & clear previous market's ticks
        const headPrice = document.getElementById("adv-trades-col-price");
        const headSize = document.getElementById("adv-trades-col-size");
        if (headPrice) headPrice.textContent = `PRICE (${market.quoteSymbol})`;
        if (headSize) headSize.textContent = `SIZE (${market.baseSymbol})`;
        this.recentPoolTrades = [];

        const amountInput = document.getElementById(
            "adv-order-amount",
        ) as HTMLInputElement | null;
        if (amountInput) amountInput.value = "";
        const pctSlider = document.getElementById(
            "adv-pct-slider",
        ) as HTMLInputElement | null;
        if (pctSlider) pctSlider.value = "0";
        const pctReadout = document.getElementById("adv-pct-readout");
        if (pctReadout) pctReadout.textContent = "0 %";

        this.renderDetailsPane();
        this.syncOrderPanelUI();
        this.loadCurrentMarketChart();
    }

    private async loadCurrentMarketChart(): Promise<void> {
        const unsupportedOverlay = document.getElementById(
            "adv-custom-unsupported",
        );
        const priceEl = document.getElementById("adv-stat-price");
        const changeEl = document.getElementById("adv-stat-change");
        const volEl = document.getElementById("adv-stat-vol");

        if (this.activeMarket.isCustom) {
            unsupportedOverlay?.classList.remove("d-none");
            this.lastSource = "unsupported";
            this.lastPrice = 0;
            if (priceEl) priceEl.textContent = "--";
            if (changeEl) {
                changeEl.textContent = "--";
                changeEl.className = "adv-stat-val mono-num";
            }
            if (volEl) volEl.textContent = "--";
            this.recentPoolTrades = [];
            this.renderTradesList();
            this.updateOrderEstimate();
            return;
        }

        unsupportedOverlay?.classList.add("d-none");

        const feed = await loadChartFeed(
            this.activeMarket.id,
            this.activeTimeframe,
        );

        if (!feed.supported || !feed.pair) {
            unsupportedOverlay?.classList.remove("d-none");
            return;
        }

        this.lastPrice = feed.lastPrice;
        this.lastSource = feed.source;
        this.recentPoolTrades = feed.trades;

        if (priceEl) {
            priceEl.textContent = `$${feed.lastPrice.toFixed(feed.pair.pricePrecision)}`;
        }
        if (changeEl) {
            const up = feed.change24hPct >= 0;
            changeEl.textContent = `${up ? "+" : ""}${feed.change24hPct.toFixed(2)}%`;
            changeEl.className = `adv-stat-val mono-num ${up ? "adv-up" : "adv-down"}`;
        }
        if (volEl) {
            volEl.textContent = formatUsdCompact(feed.volume24hUsd);
        }

        this.chartCtrl?.setMarketData({
            pairId: feed.pair.id,
            pairLabel: `${feed.pair.baseSymbol} / ${feed.pair.quoteSymbol}`,
            timeframe: this.activeTimeframe,
            precision: feed.pair.pricePrecision,
            source: feed.source,
            candles: feed.candles,
            fitContent: true,
        });

        this.renderTradesList();
        this.renderDetailsPane();
        this.updateOrderEstimate();
    }

    private renderDetailsPane(): void {
        const pane = document.getElementById("adv-pair-details-pane");
        if (!pane) return;

        const m = this.activeMarket;
        const configured = isQmsContractsConfigured();
        const feedText =
            this.lastSource === "cloudflare-d1"
                ? "Cloudflare Worker + D1 Curated Cache"
                : this.lastSource === "onchain-logs"
                  ? "Live QMS Uniswap V3 Swap Logs"
                  : this.lastSource === "unsupported"
                    ? "Custom Pair (Not Indexed)"
                    : "Testnet Preview Candles (Awaiting Contract Addresses)";

        pane.innerHTML = `
            <div class="adv-details-grid">
                <div class="adv-detail-card">
                    <div class="adv-detail-k">Market Pair</div>
                    <div class="adv-detail-v">${escapeHtml(m.baseSymbol)} / ${escapeHtml(m.quoteSymbol)}</div>
                    <div class="adv-detail-sub">${m.isCustom ? "Custom Pair" : "Curated Market"} · Fee Tier ${(m.fee / 10000).toFixed(2)}%</div>
                </div>
                <div class="adv-detail-card">
                    <div class="adv-detail-k">Chart Feed Source</div>
                    <div class="adv-detail-v">${feedText}</div>
                    <div class="adv-detail-sub">Configured via <code>src/config/qmsContracts.ts</code></div>
                </div>
                <div class="adv-detail-card">
                    <div class="adv-detail-k">QMS V3 Factory</div>
                    <div class="adv-detail-v mono-num">${configured ? QMS_CONTRACTS.factory : "Pending deployment"}</div>
                    <div class="adv-detail-sub">Official Uniswap v3 Solidity 0.8 branch</div>
                </div>
                <div class="adv-detail-card">
                    <div class="adv-detail-k">QMS SwapRouter</div>
                    <div class="adv-detail-v mono-num">${configured ? QMS_CONTRACTS.swapRouter : "Pending deployment"}</div>
                    <div class="adv-detail-sub">Standard viem execution (Chain ID 19480)</div>
                </div>
            </div>
        `;
    }

    private renderTradesList(): void {
        const list = document.getElementById("adv-trades-list");
        if (!list) return;

        const baseSym = this.activeMarket.baseSymbol;
        const quoteSym = this.activeMarket.quoteSymbol;
        const headPrice = document.getElementById("adv-trades-col-price");
        const headSize = document.getElementById("adv-trades-col-size");
        if (headPrice) headPrice.textContent = `PRICE (${quoteSym})`;
        if (headSize) headSize.textContent = `SIZE (${baseSym})`;

        const history = this.getStoredTrades().filter(
            (t) => t.pair === `${baseSym}/${quoteSym}`,
        );

        // Deduplicate by txHash so optimistic local records never double-appear
        // once the canonical Cloudflare D1 / on-chain swap is indexed.
        const seenTx = new Set<string>();
        const combined: PoolTradeTick[] = [];

        for (const t of this.recentPoolTrades) {
            if (t.txHash) seenTx.add(t.txHash.toLowerCase());
            combined.push(t);
        }

        for (const h of history) {
            const hashKey = (h.txHash || "").toLowerCase();
            if (hashKey && seenTx.has(hashKey)) continue;
            if (hashKey) seenTx.add(hashKey);
            combined.push({
                price: Number(h.price) || this.lastPrice,
                sizeBase:
                    h.side === "buy" ? Number(h.amountOut) : Number(h.amountIn),
                side: h.side,
                timestamp: Math.floor(h.timestamp / 1000),
                txHash: h.txHash,
            });
        }

        combined.sort((a, b) => b.timestamp - a.timestamp);
        const topTrades = combined.slice(0, 30);

        if (topTrades.length === 0) {
            list.innerHTML = `
                <div class="adv-empty-panel">
                    <span class="material-icons-round">candlestick_chart</span>
                    <p>${
                        isQmsContractsConfigured()
                            ? "No on-chain swaps indexed for this market yet."
                            : "Live QMS V3 Swap tape activates automatically once contract addresses are added in src/config/qmsContracts.ts."
                    }</p>
                </div>
            `;
            return;
        }

        const precision = !this.activeMarket.isCustom
            ? this.activeMarket.pricePrecision
            : 4;

        list.innerHTML = topTrades
            .map((t) => {
                const timeStr = new Date(t.timestamp * 1000).toLocaleTimeString(
                    [],
                    {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                        hour12: false,
                    },
                );
                const cls = t.side === "buy" ? "adv-up" : "adv-down";
                return `
                    <div class="adv-trade-row mono-num">
                        <span class="${cls}">${t.price.toFixed(precision)}</span>
                        <span>${formatTokenNum(t.sizeBase, 4)}</span>
                        <span class="adv-muted" style="white-space:nowrap">${timeStr}</span>
                    </div>
                `;
            })
            .join("");
    }

    private syncOrderPanelUI(): void {
        const buyBtn = document.getElementById("adv-side-buy");
        const sellBtn = document.getElementById("adv-side-sell");
        buyBtn?.classList.toggle("active", this.activeSide === "buy");
        sellBtn?.classList.toggle("active", this.activeSide === "sell");

        document.querySelectorAll<HTMLButtonElement>(".adv-order-type-tab").forEach((b) => {
            b.classList.toggle("active", b.dataset.orderType === this.activeOrderType);
        });

        const marketBody = document.getElementById("adv-market-form-body");
        const comingSoonBody = document.getElementById("adv-limit-coming-soon");
        const comingSoonTitle = document.getElementById("adv-coming-soon-title");

        if (this.activeOrderType === "market") {
            marketBody?.classList.remove("d-none");
            comingSoonBody?.classList.add("d-none");
        } else {
            marketBody?.classList.add("d-none");
            comingSoonBody?.classList.remove("d-none");
            if (comingSoonTitle) {
                comingSoonTitle.textContent =
                    this.activeOrderType === "limit"
                        ? "Limit Orders — Coming Soon"
                        : "Scale Orders — Coming Soon";
            }
        }

        const inputSymbol =
            this.activeSide === "buy"
                ? this.activeMarket.quoteSymbol
                : this.activeMarket.baseSymbol;

        const tokenBadge = document.getElementById("adv-order-token-symbol");
        if (tokenBadge) {
            tokenBadge.innerHTML = `
                <span class="adv-pill-logo">${renderTokenLogoHtml(inputSymbol)}</span>
                <span>${escapeHtml(inputSymbol)}</span>
            `;
        }

        const availEl = document.getElementById("adv-avail-balance");
        const avail = this.getAvailableInputBalance();
        if (availEl) {
            availEl.textContent = `${formatTokenNum(avail, 4)} ${inputSymbol}`;
        }

        const slipEl = document.getElementById("adv-summary-slippage");
        if (slipEl) {
            slipEl.textContent = `Est: - | Max: ${this.hooks.getSlippagePct()}%`;
        }

        const feesEl = document.getElementById("adv-summary-fees");
        if (feesEl) {
            feesEl.textContent = `${(this.activeMarket.fee / 10000).toFixed(4)}% V3 Pool`;
        }

        const submitBtn = document.getElementById(
            "adv-submit-order-btn",
        ) as HTMLButtonElement | null;
        if (submitBtn) {
            const { isConnected } = this.hooks.getWalletState();
            if (!isConnected) {
                submitBtn.textContent = "Connect Wallet";
                submitBtn.className = "adv-submit-btn neutral";
            } else {
                submitBtn.textContent =
                    this.activeSide === "buy"
                        ? `Buy ${this.activeMarket.baseSymbol}`
                        : `Sell ${this.activeMarket.baseSymbol}`;
                submitBtn.className = `adv-submit-btn ${this.activeSide}`;
            }
        }
    }

    private getAvailableInputBalance(): number {
        const inputAddr =
            this.activeSide === "buy"
                ? this.activeMarket.quoteAddress
                : this.activeMarket.baseAddress;
        const inputDec =
            this.activeSide === "buy"
                ? this.activeMarket.quoteDecimals
                : this.activeMarket.baseDecimals;
        const raw = this.balancesMap[inputAddr.toLowerCase()] ?? 0n;
        return Number(formatUnits(raw, inputDec));
    }

    private async updateOrderEstimate(): Promise<void> {
        const amountInput = document.getElementById(
            "adv-order-amount",
        ) as HTMLInputElement | null;
        const sizeEl = document.getElementById("adv-summary-size");
        const valEl = document.getElementById("adv-summary-value");
        const priceEl = document.getElementById("adv-summary-price");
        const recvEl = document.getElementById("adv-summary-received");

        const val = Number(amountInput?.value || "0");
        const precision = !this.activeMarket.isCustom
            ? this.activeMarket.pricePrecision
            : 4;

        if (!Number.isFinite(val) || val <= 0) {
            this.latestQuoteOut = 0;
            if (sizeEl) sizeEl.textContent = "-";
            if (valEl) valEl.textContent = "-";
            if (priceEl) {
                priceEl.textContent =
                    this.lastPrice > 0
                        ? `${this.lastPrice.toFixed(precision)} ${this.activeMarket.quoteSymbol}`
                        : "-";
            }
            if (recvEl) recvEl.textContent = "-";
            return;
        }

        const tokenIn =
            this.activeSide === "buy"
                ? this.activeMarket.quoteAddress
                : this.activeMarket.baseAddress;
        const tokenOut =
            this.activeSide === "buy"
                ? this.activeMarket.baseAddress
                : this.activeMarket.quoteAddress;
        const decIn =
            this.activeSide === "buy"
                ? this.activeMarket.quoteDecimals
                : this.activeMarket.baseDecimals;
        const decOut =
            this.activeSide === "buy"
                ? this.activeMarket.baseDecimals
                : this.activeMarket.quoteDecimals;

        if (isQmsContractsConfigured()) {
            const seq = ++this.quoteSeq;
            try {
                const amtInWei = parseUnits(val.toFixed(Math.min(decIn, 8)), decIn);
                const { publicClient, walletClient } = this.hooks.getWalletState();
                const quote = await getBestQuoteForInput(
                    tokenIn,
                    tokenOut,
                    amtInWei,
                    this.activeMarket.fee,
                    publicClient,
                    walletClient,
                );
                if (seq !== this.quoteSeq) return;
                if (quote.amount > 0n) {
                    const outHuman = Number(formatUnits(quote.amount, decOut));
                    this.latestQuoteOut = outHuman;
                    const effPrice =
                        this.activeSide === "buy"
                            ? val / outHuman
                            : outHuman / val;
                    if (sizeEl) {
                        sizeEl.textContent = `${formatTokenNum(
                            this.activeSide === "buy" ? outHuman : val,
                            4,
                        )} ${this.activeMarket.baseSymbol}`;
                    }
                    if (valEl) {
                        valEl.textContent = `${formatTokenNum(
                            this.activeSide === "buy" ? val : outHuman,
                            4,
                        )} ${this.activeMarket.quoteSymbol}`;
                    }
                    if (priceEl) {
                        priceEl.textContent = `${effPrice.toFixed(precision)} ${this.activeMarket.quoteSymbol}`;
                    }
                    if (recvEl) {
                        recvEl.textContent = `${formatTokenNum(outHuman, 5)} ${
                            this.activeSide === "buy"
                                ? this.activeMarket.baseSymbol
                                : this.activeMarket.quoteSymbol
                        }`;
                    }
                    return;
                }
            } catch {
                // Fall back to reference estimate
            }
        }

        if (this.lastPrice > 0) {
            const feeFactor = 1 - this.activeMarket.fee / 1_000_000;
            const estOut =
                this.activeSide === "buy"
                    ? (val / this.lastPrice) * feeFactor
                    : val * this.lastPrice * feeFactor;
            this.latestQuoteOut = estOut;

            if (sizeEl) {
                sizeEl.textContent = `${formatTokenNum(
                    this.activeSide === "buy" ? estOut : val,
                    4,
                )} ${this.activeMarket.baseSymbol}`;
            }
            if (valEl) {
                valEl.textContent = `${formatTokenNum(
                    this.activeSide === "buy" ? val : estOut,
                    4,
                )} ${this.activeMarket.quoteSymbol}`;
            }
            if (priceEl) {
                priceEl.textContent = `${this.lastPrice.toFixed(precision)} ${this.activeMarket.quoteSymbol}`;
            }
            if (recvEl) {
                recvEl.textContent = `${formatTokenNum(estOut, 5)} ${
                    this.activeSide === "buy"
                        ? this.activeMarket.baseSymbol
                        : this.activeMarket.quoteSymbol
                }`;
            }
        }
    }

    private async executeMarketOrder(): Promise<void> {
        const { isConnected, address, walletClient, publicClient } =
            this.hooks.getWalletState();

        if (!isConnected || !address || !walletClient) {
            this.hooks.openConnectModal();
            return;
        }

        if (!isQmsContractsConfigured()) {
            showLog(
                "QMS V3 contracts are not deployed yet. Paste deployed addresses in src/config/qmsContracts.ts to execute live swaps.",
                "info",
            );
            return;
        }

        const amountInput = document.getElementById(
            "adv-order-amount",
        ) as HTMLInputElement | null;
        const valStr = amountInput?.value.trim() || "";
        const valNum = Number(valStr);
        if (!valNum || valNum <= 0) {
            showLog("Enter a valid order amount.", "error");
            return;
        }

        const tokenIn =
            this.activeSide === "buy"
                ? this.activeMarket.quoteAddress
                : this.activeMarket.baseAddress;
        const tokenOut =
            this.activeSide === "buy"
                ? this.activeMarket.baseAddress
                : this.activeMarket.quoteAddress;
        const symIn =
            this.activeSide === "buy"
                ? this.activeMarket.quoteSymbol
                : this.activeMarket.baseSymbol;
        const symOut =
            this.activeSide === "buy"
                ? this.activeMarket.baseSymbol
                : this.activeMarket.quoteSymbol;
        const decIn =
            this.activeSide === "buy"
                ? this.activeMarket.quoteDecimals
                : this.activeMarket.baseDecimals;
        const decOut =
            this.activeSide === "buy"
                ? this.activeMarket.baseDecimals
                : this.activeMarket.quoteDecimals;

        const submitBtn = document.getElementById(
            "adv-submit-order-btn",
        ) as HTMLButtonElement | null;

        try {
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = "Checking approval...";
            }

            const amountInWei = parseUnits(valStr, decIn);
            const router = QMS_CONTRACTS.swapRouter;

            if (tokenIn !== QMS_NATIVE_SENTINEL) {
                const allowance = await checkAllowance(
                    tokenIn as Address,
                    address,
                    router,
                    publicClient,
                    walletClient,
                );
                if (allowance < amountInWei) {
                    if (submitBtn) submitBtn.textContent = `Approving ${symIn}...`;
                    const ok = await approve(
                        tokenIn as Address,
                        router,
                        maxUint256,
                        walletClient,
                        publicClient,
                    );
                    if (!ok) {
                        showLog("ERC-20 approval failed.", "error");
                        return;
                    }
                }
            }

            if (submitBtn) submitBtn.textContent = "Executing QMS V3 Swap...";

            const slipBps = BigInt(Math.floor(this.hooks.getSlippagePct() * 100));
            const estOutWei =
                this.latestQuoteOut > 0
                    ? parseUnits(
                          this.latestQuoteOut.toFixed(Math.min(decOut, 6)),
                          decOut,
                      )
                    : 0n;
            const minOut = (estOutWei * (10000n - slipBps)) / 10000n;
            const deadline = BigInt(
                Math.floor(Date.now() / 1000) + this.hooks.getDeadlineMins() * 60,
            );

            const txHash = await exactInput(
                tokenIn,
                tokenOut,
                this.activeMarket.fee,
                address,
                deadline,
                amountInWei,
                minOut,
                0n,
                publicClient,
                walletClient,
            );

            const effExecPrice =
                this.latestQuoteOut > 0
                    ? this.activeSide === "buy"
                        ? valNum / this.latestQuoteOut
                        : this.latestQuoteOut / valNum
                    : this.lastPrice;
            const prec = !this.activeMarket.isCustom
                ? this.activeMarket.pricePrecision
                : 4;

            this.saveTrade({
                id: `${Date.now()}`,
                timestamp: Date.now(),
                pair: `${this.activeMarket.baseSymbol}/${this.activeMarket.quoteSymbol}`,
                side: this.activeSide,
                amountIn: valStr,
                symbolIn: symIn,
                amountOut: formatTokenNum(this.latestQuoteOut, 5),
                symbolOut: symOut,
                price: effExecPrice.toFixed(prec),
                txHash,
            });

            showLog(
                `QMS Market ${this.activeSide.toUpperCase()} filled!`,
                "success",
            );
            if (amountInput) amountInput.value = "";
            this.renderTradeHistory();
            await triggerCloudflareSync();
            await this.refreshLiveMarketStats();
            await this.loadCurrentMarketChart();
            await this.refreshBalances();
            await this.hooks.onTradeExecuted();
        } catch (err) {
            console.error("Advanced QMS Swap failed:", err);
            showLog("QMS swap failed or was rejected.", "error");
        } finally {
            if (submitBtn) submitBtn.disabled = false;
            this.syncOrderPanelUI();
        }
    }

    public async refreshBalances(): Promise<void> {
        const { isConnected, address } = this.hooks.getWalletState();
        const client = getQmsPublicClient();

        if (!isConnected || !address) {
            this.balancesMap = {};
            this.syncOrderPanelUI();
            this.renderBalancesTable();
            return;
        }

        try {
            const nativeBal = await client.getBalance({ address });
            this.balancesMap[QMS_NATIVE_SENTINEL] = nativeBal;

            await Promise.all(
                QMS_TOKENS.filter((t) => t.address !== QMS_NATIVE_SENTINEL).map(
                    async (tok) => {
                        if (isPlaceholderAddress(tok.address)) {
                            this.balancesMap[tok.address.toLowerCase()] = 0n;
                            return;
                        }
                        const bal = await balanceOf(
                            tok.address as Address,
                            address,
                            client,
                            null,
                        );
                        this.balancesMap[tok.address.toLowerCase()] = bal;
                    },
                ),
            );
        } catch (err) {
            console.warn("QMS balances refresh error:", err);
        }

        this.syncOrderPanelUI();
        this.renderBalancesTable();
    }

    private renderBalancesTable(): void {
        const tbody = document.getElementById("adv-balances-tbody");
        if (!tbody) return;

        const { isConnected } = this.hooks.getWalletState();
        if (!isConnected) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" class="adv-table-empty">
                        Connect your QMS wallet to view live native &amp; ERC-20 token balances.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = QMS_TOKENS.map((t) => {
            const raw = this.balancesMap[t.address.toLowerCase()] ?? 0n;
            const human = Number(formatUnits(raw, t.decimals));
            const refPair = QMS_CURATED_PAIRS.find(
                (p) =>
                    p.baseSymbol === t.symbol ||
                    (t.symbol === "WQMS" && p.baseSymbol === "QMS"),
            );
            const mark =
                t.symbol === "USDC" || t.symbol === "USDT"
                    ? 1
                    : refPair?.previewPrice || 0;
            const usdVal = human * mark;

            return `
                <tr>
                    <td>
                        <div class="adv-bal-token">
                            <span class="adv-chip-dot adv-chip-dot-md" style="background:${t.color}">
                                ${renderTokenLogoHtml(t.symbol)}
                            </span>
                            <div>
                                <div class="adv-bal-sym">${t.symbol}</div>
                                <div class="adv-bal-name">${t.name}</div>
                            </div>
                        </div>
                    </td>
                    <td class="mono-num">${formatTokenNum(human, 5)}</td>
                    <td class="mono-num">${mark > 0 ? `$${mark.toFixed(mark < 1 ? 4 : 2)}` : "--"}</td>
                    <td class="mono-num">$${usdVal.toFixed(2)}</td>
                    <td class="text-right">
                        <a href="${QMS_FAUCET_URL}" target="_blank" rel="noopener noreferrer" class="adv-mini-link">Faucet</a>
                    </td>
                </tr>
            `;
        }).join("");
    }

    private renderBottomTab(
        tab: "balances" | "open-orders" | "history" | "positions",
    ): void {
        this.activeBottomTab = tab;
        document.querySelectorAll<HTMLButtonElement>(".adv-bottom-tab").forEach((b) => {
            b.classList.toggle("active", b.dataset.btab === tab);
        });
        document
            .getElementById("adv-bottom-balances")
            ?.classList.toggle("d-none", tab !== "balances");
        document
            .getElementById("adv-bottom-open-orders")
            ?.classList.toggle("d-none", tab !== "open-orders");
        document
            .getElementById("adv-bottom-history")
            ?.classList.toggle("d-none", tab !== "history");
        document
            .getElementById("adv-bottom-positions")
            ?.classList.toggle("d-none", tab !== "positions");

        if (tab === "balances") this.renderBalancesTable();
        if (tab === "history") this.renderTradeHistory();
    }

    private getStoredTrades(): AdvancedTradeRecord[] {
        try {
            return JSON.parse(localStorage.getItem(TRADE_HISTORY_KEY) || "[]");
        } catch {
            return [];
        }
    }

    private saveTrade(record: AdvancedTradeRecord): void {
        const list = [record, ...this.getStoredTrades()].slice(0, 50);
        try {
            localStorage.setItem(TRADE_HISTORY_KEY, JSON.stringify(list));
        } catch {
            // Ignore quota errors
        }
    }

    private renderTradeHistory(): void {
        const tbody = document.getElementById("adv-history-tbody");
        if (!tbody) return;
        const rows = this.getStoredTrades();
        if (rows.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" class="adv-table-empty">No QMS swaps executed in this browser session yet.</td>
                </tr>
            `;
            return;
        }
        tbody.innerHTML = rows
            .map((r) => {
                const dt = new Date(r.timestamp).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                });
                const cls = r.side === "buy" ? "adv-up" : "adv-down";
                return `
                    <tr class="mono-num">
                        <td>${dt}</td>
                        <td>${escapeHtml(r.pair)}</td>
                        <td class="${cls}">${r.side.toUpperCase()}</td>
                        <td>${escapeHtml(r.amountIn)} ${escapeHtml(r.symbolIn)}</td>
                        <td>${escapeHtml(r.amountOut)} ${escapeHtml(r.symbolOut)}</td>
                        <td class="text-right">
                            <a href="${QMS_EXPLORER_URL}/tx/${r.txHash}" target="_blank" rel="noopener noreferrer" class="adv-mini-link">Tx ↗</a>
                        </td>
                    </tr>
                `;
            })
            .join("");
    }

    private async refreshLiveBlock(): Promise<void> {
        const statusDot = document.getElementById("adv-status-dot");
        const statusText = document.getElementById("adv-status-text");
        const blockEl = document.getElementById("adv-live-block");

        try {
            const client = getQmsPublicClient();
            const block = await client.getBlockNumber();
            statusDot?.classList.remove("offline");
            if (statusText) statusText.textContent = "Connected · QMS Testnet 2";
            if (blockEl) blockEl.textContent = `Block ${block.toLocaleString()}`;
        } catch {
            statusDot?.classList.add("offline");
            if (statusText) statusText.textContent = "QMS RPC Reconnecting";
            if (blockEl) blockEl.textContent = "Chain ID 19480";
        }
    }

    public destroy(): void {
        if (this.blockTimer) clearInterval(this.blockTimer);
        if (this.clockTimer) clearInterval(this.clockTimer);
        this.chartCtrl?.destroy();
    }

    public getActiveBottomTab(): string {
        return this.activeBottomTab;
    }

    public getActiveRightTab(): string {
        return this.activeRightTab;
    }

    public getActiveChartPaneTab(): string {
        return this.activeChartPaneTab;
    }
}
