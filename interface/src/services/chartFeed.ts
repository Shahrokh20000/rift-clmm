// ============================================================================
// chartFeed.ts — Modular OHLCV Candle & Live Trade Feed for QMS Curated Pairs
// ============================================================================
//   1. Curated pairs ONLY -> custom pairs return `{ supported: false }` so the
//      chart cleanly shows "Custom pairs are not supported yet".
//   2. Primary source: Cloudflare Worker + D1 (`QMS_CHART_API_URL`) — $0/mo
//      Free Tier with live Cron + post-swap instant sync (`triggerCloudflareSync`).
//   3. Secondary source: direct on-chain Uniswap V3 `Swap` logs + `slot0()`
//      via standard `viem` on QMS Testnet 2 (Chain ID 19480).

import type { UTCTimestamp } from "lightweight-charts";
import { parseAbiItem, zeroAddress, type Address } from "viem";
import type { OhlcvCandle } from "./indicators";
import {
    QMS_CHART_API_URL,
    QMS_CONTRACTS,
    QMS_NATIVE_SENTINEL,
    findCuratedPairById,
    isPlaceholderAddress,
    isQmsContractsConfigured,
    type CuratedMarketPair,
} from "../config/qmsContracts";
import { getQmsPublicClient } from "../assets/clients";
import { getPoolWithDirectCall } from "../assets/getPoolDirectly";
import { readRawSqrtPriceX96 } from "../assets/readSlot0";
import { sortAddresses } from "../assets/math/sortAddress";

export type ChartTimeframe = "1m" | "5m" | "15m" | "1h" | "4h" | "1d";

export const TIMEFRAME_SECONDS: Record<ChartTimeframe, number> = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "1h": 3600,
    "4h": 14400,
    "1d": 86400,
};

export type FeedSource =
    | "cloudflare-d1"
    | "onchain-logs"
    | "preview"
    | "unsupported";

export interface PoolTradeTick {
    price: number;
    sizeBase: number;
    side: "buy" | "sell";
    timestamp: number;
    txHash?: string;
}

export interface ChartFeedResult {
    supported: boolean;
    source: FeedSource;
    pair: CuratedMarketPair | null;
    candles: OhlcvCandle[];
    trades: PoolTradeTick[];
    lastPrice: number;
    change24hPct: number;
    volume24hUsd: number;
}

const SWAP_EVENT = parseAbiItem(
    "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)",
);

export interface LiveMarketSummary {
    id: string;
    price: number;
    change24hPct: number;
    volume24hUsd: number;
}

export const fetchLiveMarkets = async (): Promise<LiveMarketSummary[]> => {
    if (!QMS_CHART_API_URL) return [];
    try {
        const base = QMS_CHART_API_URL.replace(/\/+$/, "");
        const res = await fetch(`${base}/markets`, {
            signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) return [];
        const data = (await res.json()) as {
            markets?: LiveMarketSummary[];
        };
        return Array.isArray(data.markets) ? data.markets : [];
    } catch {
        return [];
    }
};

let syncInFlight: Promise<void> | null = null;

export const triggerCloudflareSync = async (): Promise<void> => {
    if (!QMS_CHART_API_URL) return;
    if (syncInFlight) return syncInFlight;
    const base = QMS_CHART_API_URL.replace(/\/+$/, "");
    syncInFlight = (async () => {
        try {
            await fetch(`${base}/sync`, {
                method: "POST",
                keepalive: true,
                signal: AbortSignal.timeout(12000),
            });
        } catch {
            // Non-blocking best-effort refresh
        } finally {
            syncInFlight = null;
        }
    })();
    return syncInFlight;
};

/**
 * Ensures newly launched pools with only 1-12 real on-chain candles still
 * render cleanly on the TradingView time scale by prepending flat baseline
 * candles at the initial pool open price (zero fake volatility, zero volume).
 */
const padLeadingFlatCandles = (
    candles: OhlcvCandle[],
    timeframe: ChartTimeframe,
    minBars = 32,
): OhlcvCandle[] => {
    if (candles.length === 0 || candles.length >= minBars) return candles;
    const step = TIMEFRAME_SECONDS[timeframe];
    const first = candles[0];
    const padCount = minBars - candles.length;
    const padded: OhlcvCandle[] = [];
    for (let i = padCount; i >= 1; i--) {
        padded.push({
            time: (Number(first.time) - i * step) as UTCTimestamp,
            open: first.open,
            high: first.open,
            low: first.open,
            close: first.open,
            volume: 0,
        });
    }
    return [...padded, ...candles];
};

const fetchFromCloudflareApi = async (
    pair: CuratedMarketPair,
    timeframe: ChartTimeframe,
): Promise<{
    candles: OhlcvCandle[];
    trades: PoolTradeTick[];
    lastPrice: number;
    change24hPct: number;
    volume24hUsd: number;
} | null> => {
    if (!QMS_CHART_API_URL) return null;
    try {
        const base = QMS_CHART_API_URL.replace(/\/+$/, "");
        const res = await fetch(
            `${base}/candles?pair=${encodeURIComponent(pair.id)}&tf=${timeframe}&limit=200`,
            { signal: AbortSignal.timeout(7000) },
        );
        if (!res.ok) return null;
        const payload = (await res.json()) as {
            supported?: boolean;
            lastPrice?: number;
            change24hPct?: number;
            volume24hUsd?: number;
            candles?: Array<{
                time: number;
                open: number;
                high: number;
                low: number;
                close: number;
                volume?: number;
            }>;
            trades?: PoolTradeTick[];
        };
        if (!payload.candles || payload.candles.length === 0) return null;
        const sorted: OhlcvCandle[] = payload.candles
            .map((c) => ({
                time: Math.floor(c.time) as UTCTimestamp,
                open: Number(c.open),
                high: Number(c.high),
                low: Number(c.low),
                close: Number(c.close),
                volume: Number(c.volume || 0),
            }))
            .sort((a, b) => a.time - b.time);

        const last = sorted[sorted.length - 1];
        return {
            candles: padLeadingFlatCandles(sorted, timeframe, 36),
            trades: Array.isArray(payload.trades) ? payload.trades : [],
            lastPrice: Number(payload.lastPrice || last.close),
            change24hPct: Number(payload.change24hPct ?? 0),
            volume24hUsd: Number(payload.volume24hUsd ?? 0),
        };
    } catch {
        return null;
    }
};

const sqrtPriceX96ToHumanPrice = (
    sqrtPriceX96: bigint,
    baseDecimals: number,
    quoteDecimals: number,
    isBaseToken0: boolean,
): number => {
    if (sqrtPriceX96 <= 0n) return 0;
    const Q96 = 2 ** 96;
    const ratio = Number(sqrtPriceX96) / Q96;
    const rawPriceToken1PerToken0 = ratio * ratio;
    const dec0 = isBaseToken0 ? baseDecimals : quoteDecimals;
    const dec1 = isBaseToken0 ? quoteDecimals : baseDecimals;
    const adjusted = rawPriceToken1PerToken0 * Math.pow(10, dec0 - dec1);
    if (!Number.isFinite(adjusted) || adjusted <= 0) return 0;
    return isBaseToken0 ? adjusted : 1 / adjusted;
};

const fetchFromOnChainSwapLogs = async (
    pair: CuratedMarketPair,
    timeframe: ChartTimeframe,
): Promise<{
    candles: OhlcvCandle[];
    trades: PoolTradeTick[];
    lastPrice: number;
    change24hPct: number;
    volume24hUsd: number;
} | null> => {
    if (!isQmsContractsConfigured()) return null;

    try {
        const client = getQmsPublicClient();
        let poolAddr: Address = pair.poolAddress;
        const baseAddr: Address =
            pair.baseAddress === QMS_NATIVE_SENTINEL
                ? QMS_CONTRACTS.wqms
                : (pair.baseAddress as Address);
        const quoteAddr = pair.quoteAddress as Address;

        if (isPlaceholderAddress(poolAddr) && !isPlaceholderAddress(baseAddr) && !isPlaceholderAddress(quoteAddr)) {
            poolAddr = await getPoolWithDirectCall(
                baseAddr,
                quoteAddr,
                pair.fee,
                client,
            );
        }

        if (!poolAddr || poolAddr === zeroAddress || isPlaceholderAddress(poolAddr)) {
            return null;
        }

        const [token0] = sortAddresses(baseAddr, quoteAddr);
        const isBaseToken0 = baseAddr.toLowerCase() === token0.toLowerCase();

        const [latestBlock, spotSqrt] = await Promise.all([
            client.getBlockNumber(),
            readRawSqrtPriceX96(poolAddr, client),
        ]);

        const spotPrice = sqrtPriceX96ToHumanPrice(
            spotSqrt,
            pair.baseDecimals,
            pair.quoteDecimals,
            isBaseToken0,
        );

        const lookbackBlocks = 4000n;
        const fromBlock =
            latestBlock > lookbackBlocks ? latestBlock - lookbackBlocks : 0n;

        const logs = await client.getLogs({
            address: poolAddr,
            event: SWAP_EVENT,
            fromBlock,
            toBlock: latestBlock,
        });

        const step = TIMEFRAME_SECONDS[timeframe];
        const nowSec = Math.floor(Date.now() / 1000);
        const blockTimeSec = 10;
        const bucketMap = new Map<number, OhlcvCandle>();
        const trades: PoolTradeTick[] = [];

        for (const log of logs) {
            const args = log.args;
            if (!args.sqrtPriceX96) continue;
            const price = sqrtPriceX96ToHumanPrice(
                args.sqrtPriceX96,
                pair.baseDecimals,
                pair.quoteDecimals,
                isBaseToken0,
            );
            if (price <= 0) continue;

            const blockDiff = Number(latestBlock - (log.blockNumber ?? latestBlock));
            const estTs = Math.max(1, nowSec - blockDiff * blockTimeSec);
            const bucket = Math.floor(estTs / step) * step;

            const amtBaseRaw = isBaseToken0
                ? args.amount0 ?? 0n
                : args.amount1 ?? 0n;
            const absBase = amtBaseRaw < 0n ? -amtBaseRaw : amtBaseRaw;
            const sizeBase =
                Number(absBase) / Math.pow(10, pair.baseDecimals);
            const volUsd = sizeBase * price;

            const side: "buy" | "sell" = amtBaseRaw < 0n ? "buy" : "sell";
            trades.push({
                price,
                sizeBase,
                side,
                timestamp: estTs,
                txHash: log.transactionHash,
            });

            const existing = bucketMap.get(bucket);
            if (!existing) {
                bucketMap.set(bucket, {
                    time: bucket as UTCTimestamp,
                    open: price,
                    high: price,
                    low: price,
                    close: price,
                    volume: volUsd,
                });
            } else {
                existing.high = Math.max(existing.high, price);
                existing.low = Math.min(existing.low, price);
                existing.close = price;
                existing.volume += volUsd;
            }
        }

        // Ensure current spot bucket always exists
        if (spotPrice > 0) {
            const curBucket = Math.floor(nowSec / step) * step;
            const cur = bucketMap.get(curBucket);
            if (!cur) {
                bucketMap.set(curBucket, {
                    time: curBucket as UTCTimestamp,
                    open: spotPrice,
                    high: spotPrice,
                    low: spotPrice,
                    close: spotPrice,
                    volume: 0,
                });
            } else {
                cur.high = Math.max(cur.high, spotPrice);
                cur.low = Math.min(cur.low, spotPrice);
                cur.close = spotPrice;
            }
        }

        const rawCandles = Array.from(bucketMap.values()).sort(
            (a, b) => a.time - b.time,
        );
        if (rawCandles.length === 0) return null;

        const first = rawCandles[0];
        const last = rawCandles[rawCandles.length - 1];
        const change24hPct =
            first.open > 0 ? ((last.close - first.open) / first.open) * 100 : 0;
        const volume24hUsd = rawCandles.reduce((acc, c) => acc + c.volume, 0);

        return {
            candles: padLeadingFlatCandles(rawCandles, timeframe, 36),
            trades: trades.reverse().slice(0, 40),
            lastPrice: spotPrice || last.close,
            change24hPct,
            volume24hUsd,
        };
    } catch (err) {
        console.warn("QMS on-chain Swap log aggregation failed:", err);
        return null;
    }
};

export const loadChartFeed = async (
    pairId: string,
    timeframe: ChartTimeframe,
): Promise<ChartFeedResult> => {
    const pair = findCuratedPairById(pairId);

    if (!pair) {
        return {
            supported: false,
            source: "unsupported",
            pair: null,
            candles: [],
            trades: [],
            lastPrice: 0,
            change24hPct: 0,
            volume24hUsd: 0,
        };
    }

    // 1. Primary: Cloudflare Worker + D1 curated cache
    const cf = await fetchFromCloudflareApi(pair, timeframe);
    if (cf && cf.candles.length > 0) {
        return {
            supported: true,
            source: "cloudflare-d1",
            pair,
            candles: cf.candles,
            trades: cf.trades,
            lastPrice: cf.lastPrice,
            change24hPct: cf.change24hPct,
            volume24hUsd: cf.volume24hUsd,
        };
    }

    // 2. Fallback: direct on-chain QMS Uniswap v3 pool logs + slot0
    const onchain = await fetchFromOnChainSwapLogs(pair, timeframe);
    if (onchain && onchain.candles.length > 0) {
        return {
            supported: true,
            source: "onchain-logs",
            pair,
            candles: onchain.candles,
            trades: onchain.trades,
            lastPrice: onchain.lastPrice,
            change24hPct: onchain.change24hPct,
            volume24hUsd: onchain.volume24hUsd,
        };
    }

    // 3. Last-resort flat spot candle
    const step = TIMEFRAME_SECONDS[timeframe];
    const nowBucket = Math.floor(Date.now() / 1000 / step) * step;
    const baseCandle: OhlcvCandle = {
        time: nowBucket as UTCTimestamp,
        open: pair.previewPrice,
        high: pair.previewPrice,
        low: pair.previewPrice,
        close: pair.previewPrice,
        volume: 0,
    };
    return {
        supported: true,
        source: "preview",
        pair,
        candles: padLeadingFlatCandles([baseCandle], timeframe, 36),
        trades: [],
        lastPrice: pair.previewPrice,
        change24hPct: 0,
        volume24hUsd: 0,
    };
};
