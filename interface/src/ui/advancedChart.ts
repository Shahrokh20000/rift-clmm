// ============================================================================
// advancedChart.ts — Pro TradingView Chart + Logical-Coordinate Drawing Engine
// ============================================================================
// Pure TypeScript + TradingView Lightweight Charts v5 + Interactive SVG Engine
// Fixes & Upgrades:
//   - ZERO indicators enabled by default (clean Kuru-style candlestick view)
//   - Logical bar coordinates (`coordinateToLogical` / `logicalToCoordinate`)
//     so Trendlines, Rays, Channels, Fibs, Boxes & Measure tools ALWAYS follow
//     the cursor smoothly — including in future whitespace past the last candle!
//   - Full direct manipulation: select drawings, drag individual anchor points,
//     drag entire drawings, Magnet OHLC snap, Hide/Show toggle, Undo/Redo stack,
//     Escape to cancel, Delete/Backspace to remove, per-pair localStorage sync,
//     and PNG Chart Snapshot export!

import {
    AreaSeries,
    CandlestickSeries,
    ColorType,
    CrosshairMode,
    HistogramSeries,
    LineSeries,
    PriceScaleMode,
    createChart,
    type IChartApi,
    type ISeriesApi,
    type Logical,
    type MouseEventParams,
    type Time,
} from "lightweight-charts";
import {
    calculateBollingerBands,
    calculateEMA,
    calculateSMA,
    calculateVWAP,
    type OhlcvCandle,
} from "../services/indicators";
import type { ChartTimeframe, FeedSource } from "../services/chartFeed";

export type DrawingTool =
    | "crosshair"
    | "trendline"
    | "ray"
    | "hline"
    | "channel"
    | "fib"
    | "rect"
    | "measure"
    | "text";

export type ChartStyle = "candles" | "area" | "line";

export interface IndicatorFlags {
    ema9: boolean;
    ema21: boolean;
    sma50: boolean;
    ema200: boolean;
    bb: boolean;
    vwap: boolean;
    volume: boolean;
}

interface LogicalAnchor {
    logical: number;
    price: number;
}

interface ChartDrawing {
    id: number;
    type: Exclude<DrawingTool, "crosshair">;
    p1: LogicalAnchor;
    p2?: LogicalAnchor;
    p3?: LogicalAnchor; // Used by Parallel Channel
    text?: string;
    color: string;
}

interface DragState {
    drawingId: number;
    mode: "p1" | "p2" | "p3" | "move";
    startLogical: number;
    startPrice: number;
    origP1: LogicalAnchor;
    origP2?: LogicalAnchor;
    origP3?: LogicalAnchor;
    moved: boolean;
}

const FIB_LEVELS = [
    { ratio: 0, color: "#94a3b8", fill: "rgba(148, 163, 184, 0.05)" },
    { ratio: 0.236, color: "#fb7185", fill: "rgba(251, 113, 133, 0.055)" },
    { ratio: 0.382, color: "#f59e0b", fill: "rgba(245, 158, 11, 0.055)" },
    { ratio: 0.5, color: "#34d399", fill: "rgba(52, 211, 153, 0.06)" },
    { ratio: 0.618, color: "#38bdf8", fill: "rgba(56, 189, 248, 0.065)" },
    { ratio: 0.786, color: "#a78bfa", fill: "rgba(167, 139, 250, 0.055)" },
    { ratio: 1, color: "#e6d3c1", fill: "rgba(230, 211, 193, 0.05)" },
] as const;

const DRAWING_COLORS = ["#e6d3c1", "#fb7185", "#34d399", "#38bdf8", "#f59e0b"];

const escapeXml = (s: string): string =>
    (s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

const distPointToSegment = (
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
): number => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};

export class AdvancedChartController {
    private container: HTMLElement;
    private stageEl: HTMLElement;
    private overlaySvg: SVGSVGElement;
    private legendEl: HTMLElement;
    private selectionBarEl: HTMLElement | null;

    private chart: IChartApi | null = null;
    private mainSeries:
        | ISeriesApi<"Candlestick">
        | ISeriesApi<"Area">
        | ISeriesApi<"Line">
        | null = null;
    private volumeSeries: ISeriesApi<"Histogram"> | null = null;
    private ema9Series: ISeriesApi<"Line"> | null = null;
    private ema21Series: ISeriesApi<"Line"> | null = null;
    private sma50Series: ISeriesApi<"Line"> | null = null;
    private ema200Series: ISeriesApi<"Line"> | null = null;
    private vwapSeries: ISeriesApi<"Line"> | null = null;
    private bbUpperSeries: ISeriesApi<"Line"> | null = null;
    private bbMiddleSeries: ISeriesApi<"Line"> | null = null;
    private bbLowerSeries: ISeriesApi<"Line"> | null = null;

    private candles: OhlcvCandle[] = [];
    private candleByTime = new Map<number, OhlcvCandle>();
    private pairId = "QMS-USDC";
    private pairLabel = "QMS / USDC";
    private timeframe: ChartTimeframe = "1h";
    private precision = 5;
    private feedSource: FeedSource = "preview";
    private chartStyle: ChartStyle = "candles";

    private scaleMode: "normal" | "log" | "percent" = "normal";
    private isAutoScale = true;

    // ALL indicators strictly OFF by default (clean Kuru look!)
    private indicators: IndicatorFlags = {
        ema9: false,
        ema21: false,
        sma50: false,
        ema200: false,
        bb: false,
        vwap: false,
        volume: false,
    };

    private activeTool: DrawingTool = "crosshair";
    private magnetEnabled = false;
    private drawingsVisible = true;
    private activeColor = DRAWING_COLORS[0];

    private drawings: ChartDrawing[] = [];
    private undoStack: ChartDrawing[][] = [];
    private redoStack: ChartDrawing[][] = [];
    private selectedDrawingId: number | null = null;

    // Multi-step draft state for live rubber-band drawing
    private draftPoints: LogicalAnchor[] = [];
    private cursorAnchor: LogicalAnchor | null = null;
    private snappedPointCoords: { x: number; y: number } | null = null;

    private dragState: DragState | null = null;
    private nextDrawingId = 1;
    private resizeObserver: ResizeObserver | null = null;
    private rafId = 0;

    public onToolChanged?: (tool: DrawingTool) => void;
    public onDrawingsChanged?: (count: number, canUndo: boolean, canRedo: boolean) => void;

    constructor(
        container: HTMLElement,
        overlaySvg: SVGSVGElement,
        legendEl: HTMLElement,
        selectionBarEl: HTMLElement | null = null,
    ) {
        this.container = container;
        this.stageEl = container.parentElement || container;
        this.overlaySvg = overlaySvg;
        this.legendEl = legendEl;
        this.selectionBarEl = selectionBarEl;
    }

    public init(): void {
        if (this.chart) return;

        const rect = this.container.getBoundingClientRect();
        const width = Math.max(280, Math.floor(rect.width || 680));
        const height = Math.max(300, Math.floor(rect.height || 420));

        this.chart = createChart(this.container, {
            width,
            height,
            layout: {
                background: { type: ColorType.Solid, color: "#080608" },
                textColor: "#9c8f94",
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 11,
                attributionLogo: true,
            },
            grid: {
                vertLines: { color: "rgba(226, 152, 166, 0.05)" },
                horzLines: { color: "rgba(226, 152, 166, 0.05)" },
            },
            crosshair: {
                mode: CrosshairMode.Normal,
                vertLine: {
                    color: "rgba(230, 211, 193, 0.3)",
                    labelBackgroundColor: "#26161d",
                },
                horzLine: {
                    color: "rgba(230, 211, 193, 0.3)",
                    labelBackgroundColor: "#26161d",
                },
            },
            rightPriceScale: {
                borderColor: "rgba(226, 152, 166, 0.12)",
                scaleMargins: { top: 0.18, bottom: 0.12 },
            },
            timeScale: {
                borderColor: "rgba(226, 152, 166, 0.12)",
                timeVisible: true,
                secondsVisible: false,
                rightOffset: 16, // Generous right whitespace for projections!
                barSpacing: 7,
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
            this.handleCrosshairLegend(param);
        });

        this.chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
            this.scheduleRenderDrawings();
        });

        // Also re-project drawings on right-axis vertical scale dragging / wheel zoom
        this.bindNativePointerEngine();
        this.bindKeyboardShortcuts();

        this.resizeObserver = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry || !this.chart) return;
            const w = Math.floor(entry.contentRect.width);
            const h = Math.floor(entry.contentRect.height);
            if (w > 60 && h > 60) {
                this.chart.applyOptions({ width: w, height: h });
                this.overlaySvg.setAttribute("viewBox", `0 0 ${w} ${h}`);
                this.scheduleRenderDrawings();
            }
        });
        this.resizeObserver.observe(this.container);
    }

    // =========================================================================
    // Native Pointer & Logical Coordinate Engine (Fixes ALL Mouse Tracking Bugs)
    // =========================================================================

    private getPlotWidth(): number {
        const totalW = this.container.clientWidth;
        const measured = this.chart?.priceScale("right").width() || 0;
        const priceScaleW = Math.max(62, measured);
        return Math.max(40, totalW - priceScaleW);
    }

    private getPlotHeight(): number {
        const totalH = this.container.clientHeight;
        const measured = this.chart?.timeScale().height() || 0;
        const timeScaleH = Math.max(26, measured);
        return Math.max(40, totalH - timeScaleH);
    }

    private pointFromClientXY(
        clientX: number,
        clientY: number,
        applyMagnet = true,
    ): { anchor: LogicalAnchor; x: number; y: number; snapped: boolean } | null {
        if (!this.chart || !this.mainSeries) return null;
        const rect = this.container.getBoundingClientRect();
        const plotW = this.getPlotWidth();
        const plotH = this.getPlotHeight();

        // Clamp cleanly inside plot area so moving fast near edges still follows smoothly
        const rawX = clientX - rect.left;
        const rawY = clientY - rect.top;
        const x = Math.max(0, Math.min(plotW, rawX));
        const y = Math.max(0, Math.min(plotH, rawY));

        const logical = this.chart.timeScale().coordinateToLogical(x);
        const price = this.mainSeries.coordinateToPrice(y);
        if (logical === null || price === null || !Number.isFinite(price)) {
            return null;
        }

        let finalLogical = Number(logical);
        let finalPrice = Number(price);
        let snapped = false;

        // OHLC Magnet Snap when enabled!
        if (applyMagnet && this.magnetEnabled && this.candles.length > 0) {
            const idx = Math.round(finalLogical);
            if (idx >= 0 && idx < this.candles.length) {
                const c = this.candles[idx];
                const candidates = [c.open, c.high, c.low, c.close];
                let bestPrice = finalPrice;
                let bestDist = Infinity;
                for (const p of candidates) {
                    const cy = this.mainSeries.priceToCoordinate(p);
                    if (cy === null) continue;
                    const d = Math.abs(cy - y);
                    if (d < bestDist) {
                        bestDist = d;
                        bestPrice = p;
                    }
                }
                if (bestDist <= 28) {
                    finalLogical = idx;
                    finalPrice = bestPrice;
                    snapped = true;
                }
            }
        }

        const snappedX =
            this.chart.timeScale().logicalToCoordinate(finalLogical as Logical) ??
            x;
        const snappedY =
            this.mainSeries.priceToCoordinate(finalPrice) ?? y;

        return {
            anchor: { logical: finalLogical, price: finalPrice },
            x: Number(snappedX),
            y: Number(snappedY),
            snapped,
        };
    }

    private toPixel(anchor: LogicalAnchor): { x: number; y: number } | null {
        if (!this.chart || !this.mainSeries) return null;
        const x = this.chart
            .timeScale()
            .logicalToCoordinate(anchor.logical as Logical);
        const y = this.mainSeries.priceToCoordinate(anchor.price);
        if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) {
            return null;
        }
        return { x: Number(x), y: Number(y) };
    }

    private setChartInteractionsEnabled(enabled: boolean): void {
        if (!this.chart) return;
        this.chart.applyOptions({
            handleScroll: {
                mouseWheel: true,
                pressedMouseMove: enabled,
                horzTouchDrag: enabled,
                vertTouchDrag: enabled,
            },
            handleScale: {
                axisPressedMouseMove: true,
                mouseWheel: true,
                pinch: true,
            },
        });
    }

    private bindNativePointerEngine(): void {
        // Capture pointermove across the whole window while drawing or dragging so fast movement NEVER stalls!
        const onPointerMove = (e: PointerEvent) => {
            if (!this.chart || !this.mainSeries) return;

            const rect = this.container.getBoundingClientRect();
            const inChart =
                e.clientX >= rect.left &&
                e.clientX <= rect.right &&
                e.clientY >= rect.top &&
                e.clientY <= rect.bottom;

            // 1. Active drag of an existing drawing or anchor handle
            if (this.dragState) {
                const pt = this.pointFromClientXY(
                    e.clientX,
                    e.clientY,
                    this.dragState.mode !== "move",
                );
                if (!pt) return;
                const d = this.drawings.find(
                    (x) => x.id === this.dragState!.drawingId,
                );
                if (!d) return;

                if (this.dragState.mode === "p1") {
                    d.p1 = pt.anchor;
                } else if (this.dragState.mode === "p2" && d.p2) {
                    d.p2 = pt.anchor;
                } else if (this.dragState.mode === "p3" && d.p3) {
                    d.p3 = pt.anchor;
                } else if (this.dragState.mode === "move") {
                    const dLog = pt.anchor.logical - this.dragState.startLogical;
                    const dPrice = pt.anchor.price - this.dragState.startPrice;
                    d.p1 = {
                        logical: this.dragState.origP1.logical + dLog,
                        price: this.dragState.origP1.price + dPrice,
                    };
                    if (this.dragState.origP2) {
                        d.p2 = {
                            logical: this.dragState.origP2.logical + dLog,
                            price: this.dragState.origP2.price + dPrice,
                        };
                    }
                    if (this.dragState.origP3) {
                        d.p3 = {
                            logical: this.dragState.origP3.logical + dLog,
                            price: this.dragState.origP3.price + dPrice,
                        };
                    }
                }
                this.dragState.moved = true;
                this.snappedPointCoords = pt.snapped ? { x: pt.x, y: pt.y } : null;
                this.scheduleRenderDrawings();
                return;
            }

            // 2. Active drawing tool tracking — updates smoothly everywhere (even in right whitespace!)
            if (this.activeTool !== "crosshair") {
                if (!inChart && this.draftPoints.length === 0) {
                    this.snappedPointCoords = null;
                    this.scheduleRenderDrawings();
                    return;
                }
                const pt = this.pointFromClientXY(e.clientX, e.clientY, true);
                if (pt) {
                    this.cursorAnchor = pt.anchor;
                    this.snappedPointCoords = pt.snapped
                        ? { x: pt.x, y: pt.y }
                        : null;
                    this.scheduleRenderDrawings();
                }
                return;
            }

            // 3. Crosshair mode: update cursor style when hovering over a drawing or handle
            if (inChart && this.drawingsVisible && this.drawings.length > 0) {
                const localX = e.clientX - rect.left;
                const localY = e.clientY - rect.top;
                const hit = this.hitTestDrawings(localX, localY);
                if (hit) {
                    this.container.style.cursor =
                        hit.mode === "move" ? "grab" : "move";
                } else {
                    this.container.style.cursor = "crosshair";
                }
            }

            // Keep drawings synced if user is dragging price/time axis
            if (e.buttons === 1 && inChart) {
                this.scheduleRenderDrawings();
            }
        };

        const onPointerDown = (e: PointerEvent) => {
            if (e.button !== 0 || !this.chart || !this.mainSeries) return;
            const rect = this.container.getBoundingClientRect();
            const localX = e.clientX - rect.left;
            const localY = e.clientY - rect.top;

            // Ignore clicks on price axis or time axis so native axis drag/reset still works!
            if (
                localX < 0 ||
                localY < 0 ||
                localX > this.getPlotWidth() ||
                localY > this.getPlotHeight()
            ) {
                return;
            }

            // CASE A: Crosshair mode -> check hit-test to select or start dragging a drawing
            if (this.activeTool === "crosshair") {
                if (this.drawingsVisible) {
                    const hit = this.hitTestDrawings(localX, localY);
                    if (hit) {
                        const d = this.drawings.find((x) => x.id === hit.drawingId);
                        const pt = this.pointFromClientXY(e.clientX, e.clientY, false);
                        if (d && pt) {
                            e.preventDefault();
                            e.stopPropagation();
                            this.selectDrawing(d.id);
                            this.pushUndoSnapshot();
                            this.setChartInteractionsEnabled(false);
                            this.dragState = {
                                drawingId: d.id,
                                mode: hit.mode,
                                startLogical: pt.anchor.logical,
                                startPrice: pt.anchor.price,
                                origP1: { ...d.p1 },
                                origP2: d.p2 ? { ...d.p2 } : undefined,
                                origP3: d.p3 ? { ...d.p3 } : undefined,
                                moved: false,
                            };
                            this.container.style.cursor = "grabbing";
                            return;
                        }
                    }
                }
                if (this.selectedDrawingId !== null) {
                    this.selectDrawing(null);
                }
                return;
            }

            // CASE B: Drawing tool active!
            e.preventDefault();
            e.stopPropagation();
            const pt = this.pointFromClientXY(e.clientX, e.clientY, true);
            if (!pt) return;

            // 1-click tools: Horizontal Line & Text Note
            if (this.activeTool === "hline") {
                this.pushUndoSnapshot();
                const created: ChartDrawing = {
                    id: this.nextDrawingId++,
                    type: "hline",
                    p1: pt.anchor,
                    color: this.activeColor,
                };
                this.drawings.push(created);
                this.saveDrawingsToStorage();
                this.selectDrawing(created.id);
                this.finishDrawingTool();
                return;
            }

            if (this.activeTool === "text") {
                this.openInlineTextEditor(pt.x, pt.y, pt.anchor);
                return;
            }

            // 2-click tools: Trendline, Ray, Fib, Rect, Measure
            if (this.activeTool !== "channel") {
                if (this.draftPoints.length === 0) {
                    this.draftPoints = [pt.anchor];
                    this.cursorAnchor = pt.anchor;
                    this.scheduleRenderDrawings();
                } else {
                    this.pushUndoSnapshot();
                    const created: ChartDrawing = {
                        id: this.nextDrawingId++,
                        type: this.activeTool,
                        p1: this.draftPoints[0],
                        p2: pt.anchor,
                        color: this.activeColor,
                    };
                    this.drawings.push(created);
                    this.draftPoints = [];
                    this.cursorAnchor = null;
                    this.saveDrawingsToStorage();
                    this.selectDrawing(created.id);
                    this.finishDrawingTool();
                }
                return;
            }

            // 3-click tool: Parallel Channel (P1 -> P2 baseline -> P3 channel offset)
            if (this.draftPoints.length < 2) {
                this.draftPoints.push(pt.anchor);
                this.cursorAnchor = pt.anchor;
                this.scheduleRenderDrawings();
            } else {
                this.pushUndoSnapshot();
                const created: ChartDrawing = {
                    id: this.nextDrawingId++,
                    type: "channel",
                    p1: this.draftPoints[0],
                    p2: this.draftPoints[1],
                    p3: pt.anchor,
                    color: this.activeColor,
                };
                this.drawings.push(created);
                this.draftPoints = [];
                this.cursorAnchor = null;
                this.saveDrawingsToStorage();
                this.selectDrawing(created.id);
                this.finishDrawingTool();
            }
        };

        const onPointerUp = () => {
            if (!this.dragState) return;
            const moved = this.dragState.moved;
            this.dragState = null;
            this.snappedPointCoords = null;
            this.setChartInteractionsEnabled(this.activeTool === "crosshair");
            this.container.style.cursor = "crosshair";
            if (moved) {
                this.saveDrawingsToStorage();
            } else {
                // Didn't move -> pop redundant undo snapshot
                this.undoStack.pop();
            }
            this.notifyDrawingsChanged();
            this.scheduleRenderDrawings();
        };

        const onContextMenu = (e: MouseEvent) => {
            if (this.draftPoints.length > 0 || this.activeTool !== "crosshair") {
                e.preventDefault();
                this.cancelDraftAndResetTool();
            }
        };

        const onWheel = () => {
            this.scheduleRenderDrawings();
        };

        this.container.addEventListener("pointerdown", onPointerDown, true);
        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerup", onPointerUp);
        this.container.addEventListener("contextmenu", onContextMenu);
        this.container.addEventListener("wheel", onWheel, { passive: true });
    }

    private openInlineTextEditor(
        px: number,
        py: number,
        anchor: LogicalAnchor,
    ): void {
        const existing = this.stageEl.querySelector(".adv-inline-note-box");
        existing?.remove();

        const box = document.createElement("div");
        box.className = "adv-inline-note-box";
        box.style.left = `${Math.min(Math.max(12, px), this.getPlotWidth() - 210)}px`;
        box.style.top = `${Math.min(Math.max(46, py - 18), this.getPlotHeight() - 48)}px`;
        box.innerHTML = `
            <input type="text" class="adv-inline-note-input" placeholder="Type note & press Enter..." maxlength="64" />
            <button type="button" class="adv-inline-note-ok">OK</button>
        `;
        this.stageEl.appendChild(box);

        const input = box.querySelector("input") as HTMLInputElement;
        const okBtn = box.querySelector("button") as HTMLButtonElement;
        input.focus();

        const commit = () => {
            const val = input.value.trim();
            box.remove();
            if (val) {
                this.pushUndoSnapshot();
                const created: ChartDrawing = {
                    id: this.nextDrawingId++,
                    type: "text",
                    p1: anchor,
                    text: val,
                    color: this.activeColor,
                };
                this.drawings.push(created);
                this.saveDrawingsToStorage();
                this.selectDrawing(created.id);
            }
            this.finishDrawingTool();
        };

        okBtn.addEventListener("click", commit);
        input.addEventListener("keydown", (ev) => {
            ev.stopPropagation();
            if (ev.key === "Enter") commit();
            if (ev.key === "Escape") {
                box.remove();
                this.finishDrawingTool();
            }
        });
    }

    private finishDrawingTool(): void {
        // Return cleanly to Crosshair after completing a drawing (standard TradingView/Kuru UX)
        this.setDrawingTool("crosshair");
        this.onToolChanged?.("crosshair");
        this.notifyDrawingsChanged();
        this.scheduleRenderDrawings();
    }

    private cancelDraftAndResetTool(): void {
        this.draftPoints = [];
        this.cursorAnchor = null;
        this.snappedPointCoords = null;
        this.setDrawingTool("crosshair");
        this.onToolChanged?.("crosshair");
        this.scheduleRenderDrawings();
    }

    private bindKeyboardShortcuts(): void {
        document.addEventListener("keydown", (e: KeyboardEvent) => {
            const advView = document.getElementById("view-advanced");
            if (!advView || advView.classList.contains("d-none")) return;
            const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
            if (tag === "input" || tag === "textarea" || tag === "select") return;

            if (e.key === "Escape") {
                if (this.draftPoints.length > 0 || this.activeTool !== "crosshair") {
                    this.cancelDraftAndResetTool();
                } else if (this.selectedDrawingId !== null) {
                    this.selectDrawing(null);
                }
                return;
            }

            if (
                (e.key === "Delete" || e.key === "Backspace") &&
                this.selectedDrawingId !== null
            ) {
                e.preventDefault();
                this.deleteSelectedDrawing();
                return;
            }

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
                e.preventDefault();
                if (e.shiftKey) this.redoDrawing();
                else this.undoDrawing();
                return;
            }

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
                e.preventDefault();
                this.redoDrawing();
                return;
            }

            // Single-letter pro shortcuts (no modifiers)
            if (!e.ctrlKey && !e.metaKey && !e.altKey) {
                const map: Record<string, DrawingTool> = {
                    v: "crosshair",
                    t: "trendline",
                    r: "ray",
                    h: "hline",
                    c: "channel",
                    f: "fib",
                    b: "rect",
                    m: "measure",
                    a: "text",
                };
                const next = map[e.key.toLowerCase()];
                if (next) {
                    this.setDrawingTool(next);
                    this.onToolChanged?.(next);
                }
            }
        });
    }

    // =========================================================================
    // Hit Testing & Selection Bar
    // =========================================================================

    private hitTestDrawings(
        x: number,
        y: number,
    ): { drawingId: number; mode: "p1" | "p2" | "p3" | "move" } | null {
        const HANDLE_R = 11;
        const LINE_TOL = 8;

        for (let i = this.drawings.length - 1; i >= 0; i--) {
            const d = this.drawings[i];
            const c1 = this.toPixel(d.p1);
            const c2 = d.p2 ? this.toPixel(d.p2) : null;
            const c3 = d.p3 ? this.toPixel(d.p3) : null;

            // Check handles first
            if (c1 && d.type !== "hline" && Math.hypot(x - c1.x, y - c1.y) <= HANDLE_R) {
                return { drawingId: d.id, mode: "p1" };
            }
            if (c2 && Math.hypot(x - c2.x, y - c2.y) <= HANDLE_R) {
                return { drawingId: d.id, mode: "p2" };
            }
            if (c3 && Math.hypot(x - c3.x, y - c3.y) <= HANDLE_R) {
                return { drawingId: d.id, mode: "p3" };
            }

            if (d.type === "hline" && c1) {
                if (Math.abs(y - c1.y) <= LINE_TOL) {
                    return { drawingId: d.id, mode: "move" };
                }
            } else if (d.type === "text" && c1) {
                if (
                    x >= c1.x - 8 &&
                    x <= c1.x + Math.max(70, (d.text?.length || 6) * 8 + 20) &&
                    y >= c1.y - 16 &&
                    y <= c1.y + 14
                ) {
                    return { drawingId: d.id, mode: "move" };
                }
            } else if (d.type === "trendline" && c1 && c2) {
                if (distPointToSegment(x, y, c1.x, c1.y, c2.x, c2.y) <= LINE_TOL) {
                    return { drawingId: d.id, mode: "move" };
                }
            } else if (d.type === "ray" && c1 && c2) {
                const plotW = this.getPlotWidth();
                const ext = this.extendRayToEdge(c1, c2, plotW, this.getPlotHeight());
                if (distPointToSegment(x, y, c1.x, c1.y, ext.x, ext.y) <= LINE_TOL) {
                    return { drawingId: d.id, mode: "move" };
                }
            } else if (
                (d.type === "rect" || d.type === "measure" || d.type === "fib") &&
                c1 &&
                c2
            ) {
                const minX = Math.min(c1.x, c2.x) - 4;
                const maxX = Math.max(c1.x, c2.x) + 4;
                const minY = Math.min(c1.y, c2.y) - 4;
                const maxY = Math.max(c1.y, c2.y) + 4;
                if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
                    return { drawingId: d.id, mode: "move" };
                }
            } else if (d.type === "channel" && c1 && c2 && c3) {
                const dx = c2.x - c1.x;
                const dy = c2.y - c1.y;
                const offsetY = c3.y - (c1.y + (Math.abs(dx) > 0.1 ? ((c3.x - c1.x) / dx) * dy : 0));
                if (
                    distPointToSegment(x, y, c1.x, c1.y, c2.x, c2.y) <= LINE_TOL ||
                    distPointToSegment(x, y, c1.x, c1.y + offsetY, c2.x, c2.y + offsetY) <= LINE_TOL
                ) {
                    return { drawingId: d.id, mode: "move" };
                }
            }
        }
        return null;
    }

    private selectDrawing(id: number | null): void {
        this.selectedDrawingId = id;
        this.renderSelectionBar();
        this.scheduleRenderDrawings();
    }

    private renderSelectionBar(): void {
        if (!this.selectionBarEl) return;
        const d =
            this.selectedDrawingId !== null
                ? this.drawings.find((x) => x.id === this.selectedDrawingId)
                : null;
        if (!d) {
            this.selectionBarEl.classList.add("d-none");
            return;
        }
        this.selectionBarEl.classList.remove("d-none");
        const swatches = DRAWING_COLORS.map(
            (c) =>
                `<button type="button" class="adv-sel-swatch ${d.color === c ? "active" : ""}" data-color="${c}" style="background:${c}" title="Change Color"></button>`,
        ).join("");
        this.selectionBarEl.innerHTML = `
            <span class="adv-sel-label">${d.type.toUpperCase()}</span>
            <div class="adv-sel-swatches">${swatches}</div>
            <button type="button" class="adv-sel-del" id="adv-sel-delete-btn" title="Delete (Del)">
                <span class="material-icons-round">delete</span>
            </button>
        `;
        this.selectionBarEl
            .querySelectorAll<HTMLButtonElement>("[data-color]")
            .forEach((btn) => {
                btn.addEventListener("click", () => {
                    const color = btn.dataset.color;
                    if (!color) return;
                    this.pushUndoSnapshot();
                    d.color = color;
                    this.activeColor = color;
                    this.saveDrawingsToStorage();
                    this.renderSelectionBar();
                    this.scheduleRenderDrawings();
                });
            });
        this.selectionBarEl
            .querySelector("#adv-sel-delete-btn")
            ?.addEventListener("click", () => this.deleteSelectedDrawing());
    }

    public deleteSelectedDrawing(): void {
        if (this.selectedDrawingId === null) return;
        this.pushUndoSnapshot();
        this.drawings = this.drawings.filter(
            (d) => d.id !== this.selectedDrawingId,
        );
        this.selectedDrawingId = null;
        this.saveDrawingsToStorage();
        this.renderSelectionBar();
        this.notifyDrawingsChanged();
        this.scheduleRenderDrawings();
    }

    // =========================================================================
    // Undo / Redo & Storage Persistence
    // =========================================================================

    private cloneDrawings(list: ChartDrawing[]): ChartDrawing[] {
        return list.map((d) => ({
            ...d,
            p1: { ...d.p1 },
            p2: d.p2 ? { ...d.p2 } : undefined,
            p3: d.p3 ? { ...d.p3 } : undefined,
        }));
    }

    private pushUndoSnapshot(): void {
        this.undoStack.push(this.cloneDrawings(this.drawings));
        if (this.undoStack.length > 40) this.undoStack.shift();
        this.redoStack = [];
        this.notifyDrawingsChanged();
    }

    private notifyDrawingsChanged(): void {
        this.onDrawingsChanged?.(
            this.drawings.length,
            this.undoStack.length > 0,
            this.redoStack.length > 0,
        );
    }

    private storageKey(): string {
        return `rift_qms_drawings_v2_${this.pairId}`;
    }

    private saveDrawingsToStorage(): void {
        try {
            localStorage.setItem(this.storageKey(), JSON.stringify(this.drawings));
        } catch {
            // Ignore storage quota errors
        }
    }

    private loadDrawingsFromStorage(): void {
        try {
            const raw = localStorage.getItem(this.storageKey());
            if (!raw) {
                this.drawings = [];
                return;
            }
            const parsed = JSON.parse(raw) as ChartDrawing[];
            if (Array.isArray(parsed)) {
                this.drawings = parsed;
                const maxId = parsed.reduce((m, d) => Math.max(m, d.id || 0), 0);
                this.nextDrawingId = maxId + 1;
            } else {
                this.drawings = [];
            }
        } catch {
            this.drawings = [];
        }
        this.undoStack = [];
        this.redoStack = [];
        this.selectedDrawingId = null;
        this.renderSelectionBar();
        this.notifyDrawingsChanged();
    }

    // =========================================================================
    // Series Management & Indicators
    // =========================================================================

    private clearAllSeries(): void {
        if (!this.chart) return;
        const list = [
            this.mainSeries,
            this.volumeSeries,
            this.ema9Series,
            this.ema21Series,
            this.sma50Series,
            this.ema200Series,
            this.vwapSeries,
            this.bbUpperSeries,
            this.bbMiddleSeries,
            this.bbLowerSeries,
        ];
        for (const s of list) {
            if (s) {
                try {
                    this.chart.removeSeries(s);
                } catch {
                    // Ignore already removed
                }
            }
        }
        this.mainSeries = null;
        this.volumeSeries = null;
        this.ema9Series = null;
        this.ema21Series = null;
        this.sma50Series = null;
        this.ema200Series = null;
        this.vwapSeries = null;
        this.bbUpperSeries = null;
        this.bbMiddleSeries = null;
        this.bbLowerSeries = null;
    }

    private rebuildSeries(): void {
        if (!this.chart) return;
        this.clearAllSeries();

        const minMove = Number(
            (1 / Math.pow(10, this.precision)).toFixed(this.precision),
        );
        const priceFormat = {
            type: "price" as const,
            precision: this.precision,
            minMove,
        };

        if (this.chartStyle === "candles") {
            this.mainSeries = this.chart.addSeries(CandlestickSeries, {
                upColor: "#10b981",
                downColor: "#e11d48",
                borderUpColor: "#34d399",
                borderDownColor: "#fb7185",
                wickUpColor: "#34d399",
                wickDownColor: "#fb7185",
                priceFormat,
            });
        } else if (this.chartStyle === "area") {
            this.mainSeries = this.chart.addSeries(AreaSeries, {
                lineColor: "#e6d3c1",
                topColor: "rgba(185, 28, 60, 0.34)",
                bottomColor: "rgba(185, 28, 60, 0.01)",
                lineWidth: 2,
                priceFormat,
            });
        } else {
            this.mainSeries = this.chart.addSeries(LineSeries, {
                color: "#e6d3c1",
                lineWidth: 2,
                priceFormat,
            });
        }

        // Adjust bottom scale margin only when volume histogram is enabled
        this.chart.priceScale("right").applyOptions({
            scaleMargins: {
                top: 0.1,
                bottom: this.indicators.volume ? 0.24 : 0.1,
            },
        });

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

        if (this.indicators.ema200) {
            this.ema200Series = this.chart.addSeries(LineSeries, {
                color: "#f472b6",
                lineWidth: 1,
                priceLineVisible: false,
                lastValueVisible: false,
                crosshairMarkerVisible: false,
            });
        }

        if (this.indicators.vwap) {
            this.vwapSeries = this.chart.addSeries(LineSeries, {
                color: "#2dd4bf",
                lineWidth: 1,
                lineStyle: 2,
                priceLineVisible: false,
                lastValueVisible: false,
                crosshairMarkerVisible: false,
            });
        }

        if (this.indicators.bb) {
            this.bbUpperSeries = this.chart.addSeries(LineSeries, {
                color: "rgba(230, 211, 193, 0.48)",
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
                color: "rgba(230, 211, 193, 0.48)",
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
            (this.mainSeries as ISeriesApi<"Area" | "Line">).setData(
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
        if (this.ema200Series) {
            this.ema200Series.setData(calculateEMA(this.candles, 200));
        }
        if (this.vwapSeries) {
            this.vwapSeries.setData(calculateVWAP(this.candles));
        }
        if (this.bbUpperSeries && this.bbMiddleSeries && this.bbLowerSeries) {
            const bb = calculateBollingerBands(this.candles, 20, 2);
            this.bbUpperSeries.setData(bb.upper);
            this.bbMiddleSeries.setData(bb.middle);
            this.bbLowerSeries.setData(bb.lower);
        }

        this.renderLegend(this.candles[this.candles.length - 1]);
        this.scheduleRenderDrawings();
    }

    // =========================================================================
    // Public Controls API
    // =========================================================================

    public setMarketData(opts: {
        pairId: string;
        pairLabel: string;
        timeframe: ChartTimeframe;
        precision: number;
        source: FeedSource;
        candles: OhlcvCandle[];
        fitContent?: boolean;
    }): void {
        this.init();
        const pairChanged = this.pairId !== opts.pairId;
        const precisionChanged = this.precision !== opts.precision;
        this.pairId = opts.pairId;
        this.pairLabel = opts.pairLabel;
        this.timeframe = opts.timeframe;
        this.precision = opts.precision;
        this.feedSource = opts.source;
        this.candles = opts.candles;
        this.candleByTime.clear();
        for (const c of opts.candles) {
            this.candleByTime.set(Number(c.time), c);
        }

        if (pairChanged) {
            this.draftPoints = [];
            this.cursorAnchor = null;
            this.loadDrawingsFromStorage();
        } else if (this.drawings.length === 0 && this.undoStack.length === 0) {
            this.loadDrawingsFromStorage();
        }

        if (precisionChanged || !this.mainSeries) {
            this.rebuildSeries();
        } else {
            this.applyDataToSeries();
        }

        if (opts.fitContent !== false) {
            this.chart?.timeScale().fitContent();
        }
        this.scheduleRenderDrawings();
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

    public getActiveIndicatorCount(): number {
        return Object.values(this.indicators).filter(Boolean).length;
    }

    public setDrawingTool(tool: DrawingTool): void {
        this.activeTool = tool;
        this.draftPoints = [];
        this.cursorAnchor = null;
        this.snappedPointCoords = null;
        this.setChartInteractionsEnabled(tool === "crosshair");
        this.container.style.cursor =
            tool === "crosshair" ? "crosshair" : "crosshair";
        this.scheduleRenderDrawings();
    }

    public toggleMagnet(): boolean {
        this.magnetEnabled = !this.magnetEnabled;
        if (!this.magnetEnabled) {
            this.snappedPointCoords = null;
            this.scheduleRenderDrawings();
        }
        return this.magnetEnabled;
    }

    public toggleDrawingsVisibility(): boolean {
        this.drawingsVisible = !this.drawingsVisible;
        if (!this.drawingsVisible) {
            this.selectDrawing(null);
        }
        this.scheduleRenderDrawings();
        return this.drawingsVisible;
    }

    public undoDrawing(): void {
        if (this.draftPoints.length > 0) {
            this.draftPoints.pop();
            if (this.draftPoints.length === 0) this.cursorAnchor = null;
            this.scheduleRenderDrawings();
            return;
        }
        const prev = this.undoStack.pop();
        if (!prev) return;
        this.redoStack.push(this.cloneDrawings(this.drawings));
        this.drawings = prev;
        this.selectedDrawingId = null;
        this.saveDrawingsToStorage();
        this.renderSelectionBar();
        this.notifyDrawingsChanged();
        this.scheduleRenderDrawings();
    }

    public redoDrawing(): void {
        const next = this.redoStack.pop();
        if (!next) return;
        this.undoStack.push(this.cloneDrawings(this.drawings));
        this.drawings = next;
        this.selectedDrawingId = null;
        this.saveDrawingsToStorage();
        this.renderSelectionBar();
        this.notifyDrawingsChanged();
        this.scheduleRenderDrawings();
    }

    public clearDrawings(): void {
        if (this.drawings.length === 0 && this.draftPoints.length === 0) return;
        this.pushUndoSnapshot();
        this.drawings = [];
        this.draftPoints = [];
        this.cursorAnchor = null;
        this.selectedDrawingId = null;
        this.saveDrawingsToStorage();
        this.renderSelectionBar();
        this.notifyDrawingsChanged();
        this.scheduleRenderDrawings();
    }

    public setScaleMode(mode: "log" | "percent"): "normal" | "log" | "percent" {
        this.scaleMode = this.scaleMode === mode ? "normal" : mode;
        const tvMode =
            this.scaleMode === "log"
                ? PriceScaleMode.Logarithmic
                : this.scaleMode === "percent"
                  ? PriceScaleMode.Percentage
                  : PriceScaleMode.Normal;
        this.chart?.priceScale("right").applyOptions({ mode: tvMode });
        this.scheduleRenderDrawings();
        return this.scaleMode;
    }

    public toggleAutoScale(): boolean {
        this.isAutoScale = !this.isAutoScale;
        this.chart?.priceScale("right").applyOptions({
            autoScale: this.isAutoScale,
        });
        if (this.isAutoScale) {
            this.chart?.timeScale().fitContent();
        }
        this.scheduleRenderDrawings();
        return this.isAutoScale;
    }

    public fitContent(): void {
        this.chart?.timeScale().fitContent();
        this.scheduleRenderDrawings();
    }

    public setVisibleBarsPreset(bars: number): void {
        if (!this.chart || this.candles.length === 0) return;
        const total = this.candles.length;
        const from = Math.max(0, total - bars);
        this.chart.timeScale().setVisibleLogicalRange({
            from,
            to: total + 14,
        });
        this.scheduleRenderDrawings();
    }

    public downloadSnapshot(): void {
        if (!this.chart) return;
        try {
            const chartCanvas = this.chart.takeScreenshot();
            const out = document.createElement("canvas");
            out.width = chartCanvas.width;
            out.height = chartCanvas.height;
            const ctx = out.getContext("2d");
            if (!ctx) return;
            ctx.drawImage(chartCanvas, 0, 0);

            // Overlay SVG drawings onto exported PNG
            const svgData = new XMLSerializer().serializeToString(this.overlaySvg);
            const svgBlob = new Blob([svgData], {
                type: "image/svg+xml;charset=utf-8",
            });
            const url = URL.createObjectURL(svgBlob);
            const img = new Image();
            img.onload = () => {
                ctx.drawImage(img, 0, 0, out.width, out.height);
                URL.revokeObjectURL(url);
                const a = document.createElement("a");
                a.download = `rift-${this.pairId.toLowerCase()}-${this.timeframe}.png`;
                a.href = out.toDataURL("image/png");
                a.click();
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                const a = document.createElement("a");
                a.download = `rift-${this.pairId.toLowerCase()}-${this.timeframe}.png`;
                a.href = out.toDataURL("image/png");
                a.click();
            };
            img.src = url;
        } catch (err) {
            console.warn("Chart snapshot failed:", err);
        }
    }

    public resizeNow(): void {
        if (!this.chart) return;
        const rect = this.container.getBoundingClientRect();
        const w = Math.floor(rect.width);
        const h = Math.floor(rect.height);
        if (w > 60 && h > 60) {
            this.chart.applyOptions({ width: w, height: h });
            this.overlaySvg.setAttribute("viewBox", `0 0 ${w} ${h}`);
            this.scheduleRenderDrawings();
        }
    }

    // =========================================================================
    // Legend & High-FPS SVG Drawing Renderer
    // =========================================================================

    private handleCrosshairLegend(param: MouseEventParams<Time>): void {
        if (param.time !== undefined) {
            const c = this.candleByTime.get(Number(param.time));
            if (c) this.renderLegend(c);
        } else if (this.candles.length > 0) {
            this.renderLegend(this.candles[this.candles.length - 1]);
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
                  : `<span class="adv-feed-pill preview">QMS Preview</span>`;

        const activeIndTags: string[] = [];
        if (this.indicators.ema9)
            activeIndTags.push(`<span class="adv-ind-tag" style="color:#f59e0b">EMA9</span>`);
        if (this.indicators.ema21)
            activeIndTags.push(`<span class="adv-ind-tag" style="color:#38bdf8">EMA21</span>`);
        if (this.indicators.sma50)
            activeIndTags.push(`<span class="adv-ind-tag" style="color:#c084fc">SMA50</span>`);
        if (this.indicators.ema200)
            activeIndTags.push(`<span class="adv-ind-tag" style="color:#f472b6">EMA200</span>`);
        if (this.indicators.vwap)
            activeIndTags.push(`<span class="adv-ind-tag" style="color:#2dd4bf">VWAP</span>`);
        if (this.indicators.bb)
            activeIndTags.push(`<span class="adv-ind-tag" style="color:#e6d3c1">BB(20)</span>`);

        this.legendEl.innerHTML = `
            <div class="adv-legend-top">
                <span class="adv-legend-symbol">${this.pairLabel}</span>
                <span class="adv-legend-tf">· ${this.timeframe} · Rift V3</span>
                <span class="adv-live-dot"></span>
                ${sourceBadge}
            </div>
            <div class="adv-legend-ohlc mono-num">
                <span>O <b class="${colorCls}">${fmt(candle.open)}</b></span>
                <span>H <b class="${colorCls}">${fmt(candle.high)}</b></span>
                <span>L <b class="${colorCls}">${fmt(candle.low)}</b></span>
                <span>C <b class="${colorCls}">${fmt(candle.close)}</b></span>
                <span class="${colorCls}">${sign}${pct.toFixed(2)}%</span>
                ${this.indicators.volume ? `<span class="adv-legend-vol">Vol <b>$${fmtVol(candle.volume)}</b></span>` : ""}
                ${activeIndTags.join("")}
            </div>
        `;
    }

    private extendRayToEdge(
        c1: { x: number; y: number },
        c2: { x: number; y: number },
        plotW: number,
        plotH: number,
    ): { x: number; y: number } {
        const dx = c2.x - c1.x;
        const dy = c2.y - c1.y;
        if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return c2;
        const scale = Math.max(plotW, plotH) * 2.5 / Math.hypot(dx, dy);
        return { x: c1.x + dx * scale, y: c1.y + dy * scale };
    }

    private scheduleRenderDrawings(): void {
        if (this.rafId) return;
        this.rafId = requestAnimationFrame(() => {
            this.rafId = 0;
            this.renderDrawings();
        });
    }

    private renderDrawings(): void {
        const rect = this.container.getBoundingClientRect();
        const w = Math.max(1, Math.floor(rect.width));
        const h = Math.max(1, Math.floor(rect.height));
        const plotW = this.getPlotWidth();
        const plotH = this.getPlotHeight();

        this.overlaySvg.setAttribute("viewBox", `0 0 ${w} ${h}`);

        const parts: string[] = [
            `<defs><clipPath id="adv-plot-clip"><rect x="0" y="0" width="${plotW}" height="${plotH}" /></clipPath></defs>`,
        ];
        const clipped: string[] = [];
        const unclipped: string[] = [];

        const list: Array<ChartDrawing & { isDraft?: boolean }> =
            this.drawingsVisible ? [...this.drawings] : [];

        // Append live rubber-band draft drawing following cursor smoothly
        if (
            this.activeTool !== "crosshair" &&
            this.draftPoints.length > 0 &&
            this.cursorAnchor
        ) {
            if (this.activeTool === "channel") {
                if (this.draftPoints.length === 1) {
                    list.push({
                        id: -1,
                        type: "trendline",
                        p1: this.draftPoints[0],
                        p2: this.cursorAnchor,
                        color: this.activeColor,
                        isDraft: true,
                    });
                } else {
                    list.push({
                        id: -1,
                        type: "channel",
                        p1: this.draftPoints[0],
                        p2: this.draftPoints[1],
                        p3: this.cursorAnchor,
                        color: this.activeColor,
                        isDraft: true,
                    });
                }
            } else {
                list.push({
                    id: -1,
                    type: this.activeTool,
                    p1: this.draftPoints[0],
                    p2: this.cursorAnchor,
                    color: this.activeColor,
                    isDraft: true,
                });
            }
        }

        const drawHandle = (x: number, y: number, color: string, active: boolean) =>
            `<circle cx="${x}" cy="${y}" r="${active ? 5 : 3.5}" fill="#0a0709" stroke="${color}" stroke-width="${active ? 2 : 1.5}" />`;

        for (const d of list) {
            const isSel = d.id === this.selectedDrawingId;
            const strokeColor = d.isDraft ? "#fb7185" : d.color;
            const dash = d.isDraft ? 'stroke-dasharray="5 3"' : "";

            if (d.type === "hline") {
                const c1 = this.toPixel(d.p1);
                if (!c1) continue;
                clipped.push(
                    `<line x1="0" y1="${c1.y}" x2="${plotW}" y2="${c1.y}" stroke="${strokeColor}" stroke-width="${isSel ? 2 : 1.35}" stroke-dasharray="6 4" opacity="0.92" />`,
                );
                const priceLabel = d.p1.price.toFixed(this.precision);
                const badgeX = plotW + 2;
                unclipped.push(
                    `<rect x="${badgeX}" y="${c1.y - 9}" width="${Math.max(58, w - plotW - 4)}" height="18" rx="3" fill="${isSel ? "#d4264a" : "#7f1027"}" stroke="${strokeColor}" stroke-width="0.8" />`,
                    `<text x="${badgeX + Math.max(29, (w - plotW - 4) / 2)}" y="${c1.y + 4}" text-anchor="middle" fill="#faf6f6" font-family="JetBrains Mono, monospace" font-size="10">${priceLabel}</text>`,
                );
                continue;
            }

            if (d.type === "text") {
                const c1 = this.toPixel(d.p1);
                if (!c1) continue;
                const safeText = escapeXml(d.text || "Note");
                const pillW = Math.max(54, safeText.length * 6.8 + 18);
                clipped.push(
                    `<rect x="${c1.x}" y="${c1.y - 13}" width="${pillW}" height="22" rx="5" fill="rgba(18, 12, 16, 0.92)" stroke="${isSel ? "#fb7185" : strokeColor}" stroke-width="${isSel ? 1.5 : 1}" />`,
                    `<text x="${c1.x + 9}" y="${c1.y + 2}" fill="${strokeColor}" font-family="Plus Jakarta Sans, sans-serif" font-size="11" font-weight="600">${safeText}</text>`,
                );
                continue;
            }

            if ((d.type === "trendline" || d.type === "ray") && d.p2) {
                const c1 = this.toPixel(d.p1);
                const c2 = this.toPixel(d.p2);
                if (!c1 || !c2) continue;
                const endPt =
                    d.type === "ray"
                        ? this.extendRayToEdge(c1, c2, plotW, plotH)
                        : c2;
                clipped.push(
                    `<line x1="${c1.x}" y1="${c1.y}" x2="${endPt.x}" y2="${endPt.y}" stroke="${strokeColor}" stroke-width="${isSel ? 2.2 : 1.7}" ${dash} />`,
                );
                if (isSel || d.isDraft) {
                    clipped.push(
                        drawHandle(c1.x, c1.y, strokeColor, isSel),
                        drawHandle(c2.x, c2.y, strokeColor, isSel),
                    );
                    const delta = d.p2.price - d.p1.price;
                    const pct = d.p1.price > 0 ? (delta / d.p1.price) * 100 : 0;
                    const bars = Math.round(Math.abs(d.p2.logical - d.p1.logical));
                    const lbl = `${delta >= 0 ? "+" : ""}${pct.toFixed(2)}% · ${bars} bars`;
                    const lx = Math.min(plotW - 115, Math.max(8, c2.x + 10));
                    const ly = Math.max(20, c2.y - 10);
                    clipped.push(
                        `<rect x="${lx}" y="${ly - 12}" width="112" height="19" rx="4" fill="rgba(16,10,14,0.92)" stroke="${strokeColor}" stroke-width="0.9" />`,
                        `<text x="${lx + 56}" y="${ly + 1}" text-anchor="middle" fill="#faf6f6" font-family="JetBrains Mono, monospace" font-size="9.5">${lbl}</text>`,
                    );
                }
                continue;
            }

            if (d.type === "channel" && d.p2 && d.p3) {
                const c1 = this.toPixel(d.p1);
                const c2 = this.toPixel(d.p2);
                const c3 = this.toPixel(d.p3);
                if (!c1 || !c2 || !c3) continue;
                const dx = c2.x - c1.x;
                const dy = c2.y - c1.y;
                const baseYAtC3 =
                    c1.y + (Math.abs(dx) > 0.1 ? ((c3.x - c1.x) / dx) * dy : 0);
                const offY = c3.y - baseYAtC3;
                const p3a = { x: c1.x, y: c1.y + offY };
                const p3b = { x: c2.x, y: c2.y + offY };
                const mid1 = { x: c1.x, y: c1.y + offY / 2 };
                const mid2 = { x: c2.x, y: c2.y + offY / 2 };

                clipped.push(
                    `<polygon points="${c1.x},${c1.y} ${c2.x},${c2.y} ${p3b.x},${p3b.y} ${p3a.x},${p3a.y}" fill="rgba(185, 28, 60, 0.11)" />`,
                    `<line x1="${c1.x}" y1="${c1.y}" x2="${c2.x}" y2="${c2.y}" stroke="${strokeColor}" stroke-width="${isSel ? 2 : 1.5}" ${dash} />`,
                    `<line x1="${p3a.x}" y1="${p3a.y}" x2="${p3b.x}" y2="${p3b.y}" stroke="${strokeColor}" stroke-width="${isSel ? 2 : 1.5}" ${dash} />`,
                    `<line x1="${mid1.x}" y1="${mid1.y}" x2="${mid2.x}" y2="${mid2.y}" stroke="${strokeColor}" stroke-width="1" stroke-dasharray="4 4" opacity="0.55" />`,
                );
                if (isSel || d.isDraft) {
                    clipped.push(
                        drawHandle(c1.x, c1.y, strokeColor, isSel),
                        drawHandle(c2.x, c2.y, strokeColor, isSel),
                        drawHandle(c3.x, c3.y, strokeColor, isSel),
                    );
                }
                continue;
            }

            if (d.type === "rect" && d.p2) {
                const c1 = this.toPixel(d.p1);
                const c2 = this.toPixel(d.p2);
                if (!c1 || !c2) continue;
                const rx = Math.min(c1.x, c2.x);
                const ry = Math.min(c1.y, c2.y);
                const rw = Math.max(2, Math.abs(c2.x - c1.x));
                const rh = Math.max(2, Math.abs(c2.y - c1.y));
                clipped.push(
                    `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="rgba(230, 211, 193, 0.08)" stroke="${strokeColor}" stroke-width="${isSel ? 1.8 : 1.25}" ${dash} />`,
                );
                if (isSel || d.isDraft) {
                    clipped.push(
                        drawHandle(c1.x, c1.y, strokeColor, isSel),
                        drawHandle(c2.x, c2.y, strokeColor, isSel),
                    );
                }
                continue;
            }

            if (d.type === "fib" && d.p2) {
                const c1 = this.toPixel(d.p1);
                const c2 = this.toPixel(d.p2);
                if (!c1 || !c2) continue;
                const xMin = Math.min(c1.x, c2.x);
                const xMax = Math.max(c1.x, c2.x);
                const spanW = Math.max(40, xMax - xMin);
                const priceRange = d.p2.price - d.p1.price;

                // Diagonal guide
                clipped.push(
                    `<line x1="${c1.x}" y1="${c1.y}" x2="${c2.x}" y2="${c2.y}" stroke="rgba(230,211,193,0.35)" stroke-width="1" stroke-dasharray="3 3" />`,
                );

                let prevY: number | null = null;
                for (const lvl of FIB_LEVELS) {
                    const lvlPrice = d.p2.price - priceRange * lvl.ratio;
                    const ly = this.mainSeries?.priceToCoordinate(lvlPrice);
                    if (ly === null || ly === undefined) continue;
                    if (prevY !== null) {
                        const topY = Math.min(prevY, Number(ly));
                        const bandH = Math.abs(Number(ly) - prevY);
                        clipped.push(
                            `<rect x="${xMin}" y="${topY}" width="${spanW}" height="${bandH}" fill="${lvl.fill}" />`,
                        );
                    }
                    prevY = Number(ly);
                    clipped.push(
                        `<line x1="${xMin}" y1="${ly}" x2="${xMin + spanW}" y2="${ly}" stroke="${lvl.color}" stroke-width="${lvl.ratio === 0.5 || lvl.ratio === 0.618 ? 1.4 : 1}" opacity="0.88" />`,
                        `<text x="${xMin + 5}" y="${Number(ly) - 3}" fill="${lvl.color}" font-family="JetBrains Mono, monospace" font-size="9.5">${lvl.ratio} (${lvlPrice.toFixed(this.precision)})</text>`,
                    );
                }
                if (isSel || d.isDraft) {
                    clipped.push(
                        drawHandle(c1.x, c1.y, strokeColor, isSel),
                        drawHandle(c2.x, c2.y, strokeColor, isSel),
                    );
                }
                continue;
            }

            if (d.type === "measure" && d.p2) {
                const c1 = this.toPixel(d.p1);
                const c2 = this.toPixel(d.p2);
                if (!c1 || !c2) continue;
                const rx = Math.min(c1.x, c2.x);
                const ry = Math.min(c1.y, c2.y);
                const rw = Math.max(2, Math.abs(c2.x - c1.x));
                const rh = Math.max(2, Math.abs(c2.y - c1.y));
                const delta = d.p2.price - d.p1.price;
                const pct = d.p1.price > 0 ? (delta / d.p1.price) * 100 : 0;
                const bars = Math.round(Math.abs(d.p2.logical - d.p1.logical));
                const up = delta >= 0;
                const fill = up
                    ? "rgba(16, 185, 129, 0.14)"
                    : "rgba(225, 29, 72, 0.16)";
                const stroke = up ? "#34d399" : "#fb7185";
                const label = `${up ? "+" : ""}${delta.toFixed(this.precision)} (${up ? "+" : ""}${pct.toFixed(2)}%) · ${bars}b`;

                clipped.push(
                    `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="${fill}" stroke="${stroke}" stroke-width="1.2" stroke-dasharray="3 2" />`,
                    `<line x1="${rx + rw / 2}" y1="${ry}" x2="${rx + rw / 2}" y2="${ry + rh}" stroke="${stroke}" stroke-width="0.9" opacity="0.6" />`,
                    `<line x1="${rx}" y1="${ry + rh / 2}" x2="${rx + rw}" y2="${ry + rh / 2}" stroke="${stroke}" stroke-width="0.9" opacity="0.6" />`,
                );
                const boxW = Math.max(150, label.length * 6.5 + 16);
                const labelX = Math.max(
                    boxW / 2 + 6,
                    Math.min(plotW - boxW / 2 - 6, rx + rw / 2),
                );
                const labelY = Math.max(22, ry - 10);
                clipped.push(
                    `<rect x="${labelX - boxW / 2}" y="${labelY - 12}" width="${boxW}" height="21" rx="5" fill="#140d11" stroke="${stroke}" stroke-width="1" />`,
                    `<text x="${labelX}" y="${labelY + 2}" text-anchor="middle" fill="${stroke}" font-family="JetBrains Mono, monospace" font-size="10">${label}</text>`,
                );
                if (isSel || d.isDraft) {
                    clipped.push(
                        drawHandle(c1.x, c1.y, stroke, isSel),
                        drawHandle(c2.x, c2.y, stroke, isSel),
                    );
                }
            }
        }

        // Magnet snap target indicator ring
        if (this.snappedPointCoords) {
            clipped.push(
                `<circle cx="${this.snappedPointCoords.x}" cy="${this.snappedPointCoords.y}" r="6" fill="none" stroke="#38bdf8" stroke-width="1.8" />`,
                `<circle cx="${this.snappedPointCoords.x}" cy="${this.snappedPointCoords.y}" r="2.2" fill="#38bdf8" />`,
            );
        }

        parts.push(`<g clip-path="url(#adv-plot-clip)">${clipped.join("")}</g>`);
        parts.push(unclipped.join(""));
        this.overlaySvg.innerHTML = parts.join("");
    }

    public destroy(): void {
        if (this.rafId) cancelAnimationFrame(this.rafId);
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
        this.chart?.remove();
        this.chart = null;
    }
}
