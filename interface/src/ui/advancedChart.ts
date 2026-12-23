// ============================================================================
// advancedChart.ts — TradingView Lightweight Charts v5 + Drawing Tools Overlay
// ============================================================================
// Pure TypeScript + HTML Canvas / SVG — zero React!
// Includes:
//   - Candlesticks & Line series + Volume Histogram
//   - Live OHLCV hover legend (O H L C % Vol)
//   - Toggleable Technical Indicators: EMA 9, EMA 21, SMA 50, Bollinger Bands
//   - Log / Auto price scale modes & Fullscreen
//   - Interactive left Drawing Toolbar: Crosshair, Trendline, Horizontal Line,
//     Measure Price Range, and Clear Drawings (re-projected on pan/zoom!)

import {
    CandlestickSeries,
    ColorType,
    CrosshairMode,
    HistogramSeries,
    LineSeries,
    PriceScaleMode,
    createChart,
    type IChartApi,
    type ISeriesApi,
    type MouseEventParams,
    type Time,
} from "lightweight-charts";
import {
    calculateBollingerBands,
    calculateEMA,
    calculateSMA,
    type OhlcvCandle,
} from "../services/indicators";
import type { ChartTimeframe, FeedSource } from "../services/chartFeed";

export type DrawingTool = "crosshair" | "trendline" | "hline" | "measure";
export type ChartStyle = "candles" | "line";

export interface IndicatorFlags {
    ema9: boolean;
    ema21: boolean;
    sma50: boolean;
    bb: boolean;
    volume: boolean;
}

interface AnchorPoint {
    time: Time;
    price: number;
}

interface ChartDrawing {
    id: number;
    type: "trendline" | "hline" | "measure";
    p1: AnchorPoint;
    p2?: AnchorPoint;
}

export class AdvancedChartController {
    private container: HTMLElement;
    private overlaySvg: SVGSVGElement;
    private legendEl: HTMLElement;
    private chart: IChartApi | null = null;
    private mainSeries:
        | ISeriesApi<"Candlestick">
        | ISeriesApi<"Line">
        | null = null;
    private volumeSeries: ISeriesApi<"Histogram"> | null = null;
    private ema9Series: ISeriesApi<"Line"> | null = null;
    private ema21Series: ISeriesApi<"Line"> | null = null;
    private sma50Series: ISeriesApi<"Line"> | null = null;
    private bbUpperSeries: ISeriesApi<"Line"> | null = null;
    private bbMiddleSeries: ISeriesApi<"Line"> | null = null;
    private bbLowerSeries: ISeriesApi<"Line"> | null = null;

    private candles: OhlcvCandle[] = [];
    private candleByTime = new Map<number, OhlcvCandle>();
    private pairLabel = "QMS / USDC";
    private timeframe: ChartTimeframe = "1h";
    private precision = 5;
    private feedSource: FeedSource = "preview";
    private chartStyle: ChartStyle = "candles";
    private isLogScale = false;
    private isAutoScale = true;

    private indicators: IndicatorFlags = {
        ema9: true,
        ema21: true,
        sma50: false,
        bb: false,
        volume: true,
    };

    private activeTool: DrawingTool = "crosshair";
    private drawings: ChartDrawing[] = [];
    private pendingAnchor: AnchorPoint | null = null;
    private hoverAnchor: AnchorPoint | null = null;
    private nextDrawingId = 1;
    private resizeObserver: ResizeObserver | null = null;

    constructor(
        container: HTMLElement,
        overlaySvg: SVGSVGElement,
        legendEl: HTMLElement,
    ) {
        this.container = container;
        this.overlaySvg = overlaySvg;
        this.legendEl = legendEl;
    }

    public init(): void {
        if (this.chart) return;

        const rect = this.container.getBoundingClientRect();
        const width = Math.max(300, Math.floor(rect.width || 680));
        const height = Math.max(320, Math.floor(rect.height || 440));

        this.chart = createChart(this.container, {
            width,
            height,
            layout: {
                background: { type: ColorType.Solid, color: "#080608" },
                textColor: "#9c8f94",
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 11,
            },
            grid: {
                vertLines: { color: "rgba(226, 152, 166, 0.055)" },
                horzLines: { color: "rgba(226, 152, 166, 0.055)" },
            },
            crosshair: {
                mode: CrosshairMode.Normal,
                vertLine: {
                    color: "rgba(230, 211, 193, 0.32)",
                    labelBackgroundColor: "#26161d",
                },
                horzLine: {
                    color: "rgba(230, 211, 193, 0.32)",
                    labelBackgroundColor: "#26161d",
                },
            },
            rightPriceScale: {
                borderColor: "rgba(226, 152, 166, 0.12)",
                scaleMargins: { top: 0.1, bottom: 0.22 },
            },
            timeScale: {
                borderColor: "rgba(226, 152, 166, 0.12)",
                timeVisible: true,
                secondsVisible: false,
            },
            handleScroll: {
                mouseWheel: true,
                pressedMouseMove: true,
                horzTouchDrag: true,
                vertTouchDrag: true,
            },
            handleScale: {
                axisPressedMouseMove: true,
                mouseWheel: true,
                pinch: true,
            },
        });

        this.rebuildSeries();

        this.chart.subscribeCrosshairMove((param: MouseEventParams<Time>) => {
            this.handleCrosshairMove(param);
        });

        this.chart.subscribeClick((param: MouseEventParams<Time>) => {
            this.handleChartClick(param);
        });

        this.chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
            this.renderDrawings();
        });

        this.resizeObserver = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry || !this.chart) return;
            const w = Math.floor(entry.contentRect.width);
            const h = Math.floor(entry.contentRect.height);
            if (w > 60 && h > 60) {
                this.chart.applyOptions({ width: w, height: h });
                this.overlaySvg.setAttribute("viewBox", `0 0 ${w} ${h}`);
                this.renderDrawings();
            }
        });
        this.resizeObserver.observe(this.container);
    }

    private clearAllSeries(): void {
        if (!this.chart) return;
        const list = [
            this.mainSeries,
            this.volumeSeries,
            this.ema9Series,
            this.ema21Series,
            this.sma50Series,
            this.bbUpperSeries,
            this.bbMiddleSeries,
            this.bbLowerSeries,
        ];
        for (const s of list) {
            if (s) {
                try {
                    this.chart.removeSeries(s);
                } catch {
                    // Ignore already removed series
                }
            }
        }
        this.mainSeries = null;
        this.volumeSeries = null;
        this.ema9Series = null;
        this.ema21Series = null;
        this.sma50Series = null;
        this.bbUpperSeries = null;
        this.bbMiddleSeries = null;
        this.bbLowerSeries = null;
    }

    private rebuildSeries(): void {
        if (!this.chart) return;
        this.clearAllSeries();

        const minMove = Number((1 / Math.pow(10, this.precision)).toFixed(this.precision));

        if (this.chartStyle === "candles") {
            this.mainSeries = this.chart.addSeries(CandlestickSeries, {
                upColor: "#10b981",
                downColor: "#e11d48",
                borderUpColor: "#34d399",
                borderDownColor: "#fb7185",
                wickUpColor: "#34d399",
                wickDownColor: "#fb7185",
                priceFormat: {
                    type: "price",
                    precision: this.precision,
                    minMove,
                },
            });
        } else {
            this.mainSeries = this.chart.addSeries(LineSeries, {
                color: "#e6d3c1",
                lineWidth: 2,
                priceFormat: {
                    type: "price",
                    precision: this.precision,
                    minMove,
                },
            });
        }

        if (this.indicators.volume) {
            this.volumeSeries = this.chart.addSeries(HistogramSeries, {
                priceFormat: { type: "volume" },
                priceScaleId: "vol",
            });
            this.chart.priceScale("vol").applyOptions({
                scaleMargins: { top: 0.82, bottom: 0 },
            });
        }

        if (this.indicators.ema9) {
            this.ema9Series = this.chart.addSeries(LineSeries, {
                color: "#f59e0b",
                lineWidth: 1,
                priceLineVisible: false,
                lastValueVisible: false,
                crosshairMarkerVisible: false,
            });
        }

        if (this.indicators.ema21) {
            this.ema21Series = this.chart.addSeries(LineSeries, {
                color: "#38bdf8",
                lineWidth: 1,
                priceLineVisible: false,
                lastValueVisible: false,
                crosshairMarkerVisible: false,
            });
        }

        if (this.indicators.sma50) {
            this.sma50Series = this.chart.addSeries(LineSeries, {
                color: "#c084fc",
                lineWidth: 1,
                priceLineVisible: false,
                lastValueVisible: false,
                crosshairMarkerVisible: false,
            });
        }

        if (this.indicators.bb) {
            this.bbUpperSeries = this.chart.addSeries(LineSeries, {
                color: "rgba(230, 211, 193, 0.45)",
                lineWidth: 1,
                priceLineVisible: false,
                lastValueVisible: false,
                crosshairMarkerVisible: false,
            });
            this.bbMiddleSeries = this.chart.addSeries(LineSeries, {
                color: "rgba(230, 211, 193, 0.25)",
                lineWidth: 1,
                lineStyle: 2,
                priceLineVisible: false,
                lastValueVisible: false,
                crosshairMarkerVisible: false,
            });
            this.bbLowerSeries = this.chart.addSeries(LineSeries, {
                color: "rgba(230, 211, 193, 0.45)",
                lineWidth: 1,
                priceLineVisible: false,
                lastValueVisible: false,
                crosshairMarkerVisible: false,
            });
        }

        this.applyDataToSeries();
    }

    private applyDataToSeries(): void {
        if (!this.mainSeries || this.candles.length === 0) return;

        if (this.chartStyle === "candles") {
            (this.mainSeries as ISeriesApi<"Candlestick">).setData(
                this.candles.map((c) => ({
                    time: c.time,
                    open: c.open,
                    high: c.high,
                    low: c.low,
                    close: c.close,
                })),
            );
        } else {
            (this.mainSeries as ISeriesApi<"Line">).setData(
                this.candles.map((c) => ({
                    time: c.time,
                    value: c.close,
                })),
            );
        }

        if (this.volumeSeries) {
            this.volumeSeries.setData(
                this.candles.map((c) => ({
                    time: c.time,
                    value: c.volume,
                    color:
                        c.close >= c.open
                            ? "rgba(16, 185, 129, 0.28)"
                            : "rgba(225, 29, 72, 0.28)",
                })),
            );
        }

        if (this.ema9Series) {
            this.ema9Series.setData(calculateEMA(this.candles, 9));
        }
        if (this.ema21Series) {
            this.ema21Series.setData(calculateEMA(this.candles, 21));
        }
        if (this.sma50Series) {
            this.sma50Series.setData(calculateSMA(this.candles, 50));
        }
        if (this.bbUpperSeries && this.bbMiddleSeries && this.bbLowerSeries) {
            const bb = calculateBollingerBands(this.candles, 20, 2);
            this.bbUpperSeries.setData(bb.upper);
            this.bbMiddleSeries.setData(bb.middle);
            this.bbLowerSeries.setData(bb.lower);
        }

        this.renderLegend(this.candles[this.candles.length - 1]);
        this.renderDrawings();
    }

    public setMarketData(opts: {
        pairLabel: string;
        timeframe: ChartTimeframe;
        precision: number;
        source: FeedSource;
        candles: OhlcvCandle[];
        fitContent?: boolean;
    }): void {
        this.init();
        const precisionChanged = this.precision !== opts.precision;
        this.pairLabel = opts.pairLabel;
        this.timeframe = opts.timeframe;
        this.precision = opts.precision;
        this.feedSource = opts.source;
        this.candles = opts.candles;
        this.candleByTime.clear();
        for (const c of opts.candles) {
            this.candleByTime.set(Number(c.time), c);
        }

        if (precisionChanged || !this.mainSeries) {
            this.rebuildSeries();
        } else {
            this.applyDataToSeries();
        }

        if (opts.fitContent !== false) {
            this.chart?.timeScale().fitContent();
        }
        this.renderDrawings();
    }

    public setChartStyle(style: ChartStyle): void {
        if (this.chartStyle === style) return;
        this.chartStyle = style;
        this.rebuildSeries();
    }

    public toggleIndicator(key: keyof IndicatorFlags): boolean {
        this.indicators[key] = !this.indicators[key];
        this.rebuildSeries();
        return this.indicators[key];
    }

    public getIndicators(): IndicatorFlags {
        return { ...this.indicators };
    }

    public setDrawingTool(tool: DrawingTool): void {
        this.activeTool = tool;
        this.pendingAnchor = null;
        this.hoverAnchor = null;
        this.container.style.cursor =
            tool === "crosshair" ? "default" : "crosshair";
        this.renderDrawings();
    }

    public undoDrawing(): void {
        if (this.pendingAnchor) {
            this.pendingAnchor = null;
        } else {
            this.drawings.pop();
        }
        this.renderDrawings();
    }

    public clearDrawings(): void {
        this.drawings = [];
        this.pendingAnchor = null;
        this.hoverAnchor = null;
        this.renderDrawings();
    }

    public toggleLogScale(): boolean {
        this.isLogScale = !this.isLogScale;
        this.chart?.priceScale("right").applyOptions({
            mode: this.isLogScale
                ? PriceScaleMode.Logarithmic
                : PriceScaleMode.Normal,
        });
        this.renderDrawings();
        return this.isLogScale;
    }

    public toggleAutoScale(): boolean {
        this.isAutoScale = !this.isAutoScale;
        this.chart?.priceScale("right").applyOptions({
            autoScale: this.isAutoScale,
        });
        if (this.isAutoScale) {
            this.chart?.timeScale().fitContent();
        }
        this.renderDrawings();
        return this.isAutoScale;
    }

    public fitContent(): void {
        this.chart?.timeScale().fitContent();
        this.renderDrawings();
    }

    public setVisibleBarsPreset(bars: number): void {
        if (!this.chart || this.candles.length === 0) return;
        const total = this.candles.length;
        const from = Math.max(0, total - bars);
        this.chart.timeScale().setVisibleLogicalRange({
            from,
            to: total + 4,
        });
        this.renderDrawings();
    }

    public resizeNow(): void {
        if (!this.chart) return;
        const rect = this.container.getBoundingClientRect();
        const w = Math.floor(rect.width);
        const h = Math.floor(rect.height);
        if (w > 60 && h > 60) {
            this.chart.applyOptions({ width: w, height: h });
            this.overlaySvg.setAttribute("viewBox", `0 0 ${w} ${h}`);
            this.renderDrawings();
        }
    }

    private handleCrosshairMove(param: MouseEventParams<Time>): void {
        if (param.time !== undefined) {
            const c = this.candleByTime.get(Number(param.time));
            if (c) {
                this.renderLegend(c);
            }
        } else if (this.candles.length > 0) {
            this.renderLegend(this.candles[this.candles.length - 1]);
        }

        if (
            this.pendingAnchor &&
            param.point &&
            param.time !== undefined &&
            this.mainSeries
        ) {
            const price = this.mainSeries.coordinateToPrice(param.point.y);
            if (price !== null) {
                this.hoverAnchor = { time: param.time, price };
                this.renderDrawings();
            }
        }
    }

    private handleChartClick(param: MouseEventParams<Time>): void {
        if (
            this.activeTool === "crosshair" ||
            !param.point ||
            param.time === undefined ||
            !this.mainSeries
        ) {
            return;
        }

        const price = this.mainSeries.coordinateToPrice(param.point.y);
        if (price === null) return;

        const anchor: AnchorPoint = { time: param.time, price };

        if (this.activeTool === "hline") {
            this.drawings.push({
                id: this.nextDrawingId++,
                type: "hline",
                p1: anchor,
            });
            this.renderDrawings();
            return;
        }

        if (!this.pendingAnchor) {
            this.pendingAnchor = anchor;
            this.hoverAnchor = anchor;
            this.renderDrawings();
        } else {
            this.drawings.push({
                id: this.nextDrawingId++,
                type: this.activeTool,
                p1: this.pendingAnchor,
                p2: anchor,
            });
            this.pendingAnchor = null;
            this.hoverAnchor = null;
            this.renderDrawings();
        }
    }

    private renderLegend(candle: OhlcvCandle): void {
        const diff = candle.close - candle.open;
        const pct = candle.open > 0 ? (diff / candle.open) * 100 : 0;
        const isUp = diff >= 0;
        const colorCls = isUp ? "adv-up" : "adv-down";
        const sign = isUp ? "+" : "";
        const fmt = (n: number) => n.toFixed(this.precision);
        const fmtVol = (v: number) =>
            v >= 1_000_000
                ? `${(v / 1_000_000).toFixed(2)}M`
                : v >= 1_000
                  ? `${(v / 1_000).toFixed(1)}K`
                  : v.toFixed(0);

        const sourceBadge =
            this.feedSource === "cloudflare-d1"
                ? `<span class="adv-feed-pill live">CF D1 Feed</span>`
                : this.feedSource === "onchain-logs"
                  ? `<span class="adv-feed-pill live">QMS On-Chain</span>`
                  : `<span class="adv-feed-pill preview">QMS Testnet Preview</span>`;

        const activeIndTags: string[] = [];
        if (this.indicators.ema9)
            activeIndTags.push(`<span class="adv-ind-tag" style="color:#f59e0b">EMA9</span>`);
        if (this.indicators.ema21)
            activeIndTags.push(`<span class="adv-ind-tag" style="color:#38bdf8">EMA21</span>`);
        if (this.indicators.sma50)
            activeIndTags.push(`<span class="adv-ind-tag" style="color:#c084fc">SMA50</span>`);
        if (this.indicators.bb)
            activeIndTags.push(`<span class="adv-ind-tag" style="color:#e6d3c1">BB(20)</span>`);

        this.legendEl.innerHTML = `
            <div class="adv-legend-top">
                <span class="adv-legend-symbol">${this.pairLabel}</span>
                <span class="adv-legend-tf">${this.timeframe} · Rift V3</span>
                <span class="adv-live-dot"></span>
                ${sourceBadge}
            </div>
            <div class="adv-legend-ohlc mono-num">
                <span>O <b class="${colorCls}">${fmt(candle.open)}</b></span>
                <span>H <b class="${colorCls}">${fmt(candle.high)}</b></span>
                <span>L <b class="${colorCls}">${fmt(candle.low)}</b></span>
                <span>C <b class="${colorCls}">${fmt(candle.close)}</b></span>
                <span class="${colorCls}">${sign}${pct.toFixed(2)}%</span>
                <span class="adv-legend-vol">Vol <b>$${fmtVol(candle.volume)}</b></span>
                ${activeIndTags.join("")}
            </div>
        `;
    }

    private toCoords(anchor: AnchorPoint): { x: number; y: number } | null {
        if (!this.chart || !this.mainSeries) return null;
        const x = this.chart.timeScale().timeToCoordinate(anchor.time);
        const y = this.mainSeries.priceToCoordinate(anchor.price);
        if (x === null || y === null) return null;
        return { x, y };
    }

    private renderDrawings(): void {
        const rect = this.container.getBoundingClientRect();
        const w = Math.max(1, Math.floor(rect.width));
        const h = Math.max(1, Math.floor(rect.height));
        this.overlaySvg.setAttribute("viewBox", `0 0 ${w} ${h}`);

        const parts: string[] = [];

        const items: ChartDrawing[] = [...this.drawings];
        if (
            this.pendingAnchor &&
            this.hoverAnchor &&
            (this.activeTool === "trendline" || this.activeTool === "measure")
        ) {
            items.push({
                id: -1,
                type: this.activeTool,
                p1: this.pendingAnchor,
                p2: this.hoverAnchor,
            });
        }

        for (const d of items) {
            if (d.type === "hline" && this.mainSeries) {
                const y = this.mainSeries.priceToCoordinate(d.p1.price);
                if (y === null || y < 0 || y > h) continue;
                const priceLabel = d.p1.price.toFixed(this.precision);
                parts.push(
                    `<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="#e6d3c1" stroke-width="1.25" stroke-dasharray="5 4" opacity="0.88" />`,
                );
                parts.push(
                    `<rect x="${Math.max(4, w - 82)}" y="${y - 9}" width="76" height="18" rx="3" fill="#b91c3c" />`,
                );
                parts.push(
                    `<text x="${Math.max(8, w - 44)}" y="${y + 4}" text-anchor="middle" fill="#faf6f6" font-family="JetBrains Mono, monospace" font-size="10">${priceLabel}</text>`,
                );
                continue;
            }

            if (d.type === "trendline" && d.p2) {
                const c1 = this.toCoords(d.p1);
                const c2 = this.toCoords(d.p2);
                if (!c1 || !c2) continue;
                const isDraft = d.id === -1;
                parts.push(
                    `<line x1="${c1.x}" y1="${c1.y}" x2="${c2.x}" y2="${c2.y}" stroke="${isDraft ? "#fb7185" : "#e6d3c1"}" stroke-width="1.6" ${isDraft ? 'stroke-dasharray="4 3"' : ""} />`,
                );
                parts.push(
                    `<circle cx="${c1.x}" cy="${c1.y}" r="3.5" fill="#b91c3c" stroke="#faf6f6" stroke-width="1" />`,
                );
                parts.push(
                    `<circle cx="${c2.x}" cy="${c2.y}" r="3.5" fill="#b91c3c" stroke="#faf6f6" stroke-width="1" />`,
                );
                continue;
            }

            if (d.type === "measure" && d.p2) {
                const c1 = this.toCoords(d.p1);
                const c2 = this.toCoords(d.p2);
                if (!c1 || !c2) continue;
                const rx = Math.min(c1.x, c2.x);
                const ry = Math.min(c1.y, c2.y);
                const rw = Math.max(2, Math.abs(c2.x - c1.x));
                const rh = Math.max(2, Math.abs(c2.y - c1.y));
                const delta = d.p2.price - d.p1.price;
                const pct = d.p1.price > 0 ? (delta / d.p1.price) * 100 : 0;
                const up = delta >= 0;
                const fill = up
                    ? "rgba(16, 185, 129, 0.14)"
                    : "rgba(225, 29, 72, 0.16)";
                const stroke = up ? "#34d399" : "#fb7185";
                const label = `${up ? "+" : ""}${delta.toFixed(this.precision)} (${up ? "+" : ""}${pct.toFixed(2)}%)`;

                parts.push(
                    `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${fill}" stroke="${stroke}" stroke-width="1" stroke-dasharray="3 2" />`,
                );
                const labelX = rx + rw / 2;
                const labelY = Math.max(16, ry - 8);
                parts.push(
                    `<rect x="${labelX - 72}" y="${labelY - 12}" width="144" height="20" rx="4" fill="#140d11" stroke="${stroke}" stroke-width="1" />`,
                );
                parts.push(
                    `<text x="${labelX}" y="${labelY + 2}" text-anchor="middle" fill="${stroke}" font-family="JetBrains Mono, monospace" font-size="10">${label}</text>`,
                );
            }
        }

        this.overlaySvg.innerHTML = parts.join("");
    }

    public destroy(): void {
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        this.chart?.remove();
        this.chart = null;
    }
}
