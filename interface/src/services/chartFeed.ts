// ============================================================================
// chartFeed.ts — Modular OHLCV Candle Feed for QMS Curated Pairs
// ============================================================================
// Architecture:
//   1. Curated pairs ONLY -> prevents RPC/DB exhaustion. Non-curated custom
//      pairs immediately return `{ supported: false }` so the UI shows
//      "Custom pairs are not supported yet".
//   2. Primary source (when configured): Cloudflare Worker + D1 cached OHLCV
//      API (`QMS_CHART_API_URL`) — $0/month on Cloudflare Free Tier.
//   3. Secondary source (when QMS V3 pool contracts are deployed): on-chain
//      Uniswap V3 `Swap` event log aggregation via standard viem `getLogs`.
//   4. Pre-deployment fallback: deterministic labeled testnet preview candles
//      so traders & reviewers can inspect all TradingView charting tools
//      before QMS contracts are deployed.

import type { UTCTimestamp } from "lightweight-charts";
import { parseAbiItem, zeroAddress, type Address } from "viem";
import type { OhlcvCandle } from "./indicators";
import {
    QMS_CHART_API_URL,
    findCuratedPairById,
    isPlaceholderAddress,
    isQmsContractsConfigured,
    type CuratedMarketPair,
} from "../config/qmsContracts";
import { getQmsPublicClient } from "../assets/clients";
import { getPoolWithDirectCall } from "../assets/getPoolDirectly";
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

// Deterministic seeded PRNG so preview candles remain consistent per pair & tf
const mulberry32 = (seed: number) => {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

const hashSeed = (input: string): number => {
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
        h ^= input.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
};

const generatePreviewCandles = (
    pair: CuratedMarketPair,
    timeframe: ChartTimeframe,
    count = 160,
): OhlcvCandle[] => {
    const step = TIMEFRAME_SECONDS[timeframe];
    const nowAligned = Math.floor(Date.now() / 1000 / step) * step;
    const rng = mulberry32(hashSeed(`${pair.id}:${timeframe}:rift-qms-v3`));

    const baseVol =
        pair.baseSymbol === "USDT"
            ? 0.00045
            : pair.baseSymbol === "WBTC" || pair.baseSymbol === "WETH"
              ? 0.0085
              : 0.0175;
    const tfScale = Math.sqrt(step / 3600);
    const volatility = baseVol * Math.max(0.35, Math.min(2.2, tfScale));

    // Walk backwards then rescale so final close matches pair.previewPrice
    const rawCloses: number[] = [1.0];
    let driftBias = 0.0004;
    for (let i = 1; i < count; i++) {
        if (i % 24 === 0) {
            driftBias = (rng() - 0.47) * volatility * 0.45;
        }
        const shock = (rng() + rng() + rng() - 1.5) * volatility;
        const next = Math.max(0.25, rawCloses[i - 1] * (1 + driftBias + shock));
        rawCloses.push(next);
    }

    const scale = pair.previewPrice / rawCloses[rawCloses.length - 1];
    const candles: OhlcvCandle[] = [];

    for (let i = 0; i < count; i++) {
        const time = (nowAligned - (count - 1 - i) * step) as UTCTimestamp;
        const close = rawCloses[i] * scale;
        const open = i === 0 ? close * (1 - volatility * 0.25) : candles[i - 1].close;
        const wickUp = Math.abs(rng() * volatility * 0.75) * Math.max(open, close);
        const wickDown = Math.abs(rng() * volatility * 0.75) * Math.min(open, close);
        const high = Math.max(open, close) + wickUp;
        const low = Math.max(pair.previewPrice * 0.05, Math.min(open, close) - wickDown);
        const baseVolumeScale = pair.previewVolume24h / (86400 / step);
        const volume = baseVolumeScale * (0.45 + rng() * 1.65);

        candles.push({
            time,
            open,
            high,
            low,
            close,
            volume,
        });
    }

    return candles;
};

const fetchFromCloudflareApi = async (
    pair: CuratedMarketPair,
    timeframe: ChartTimeframe,
): Promise<OhlcvCandle[] | null> => {
    if (!QMS_CHART_API_URL) return null;
    try {
        const base = QMS_CHART_API_URL.replace(/\/+$/, "");
        const res = await fetch(
            `${base}/candles?pair=${encodeURIComponent(pair.id)}&tf=${timeframe}&limit=200`,
            { signal: AbortSignal.timeout(6000) },
        );
        if (!res.ok) return null;
        const payload = (await res.json()) as {
            candles?: Array<{
                time: number;
                open: number;
                high: number;
                low: number;
                close: number;
                volume?: number;
            }>;
        };
        if (!payload.candles || payload.candles.length === 0) return null;
        return payload.candles
            .map((c) => ({
                time: Math.floor(c.time) as UTCTimestamp,
                open: Number(c.open),
                high: Number(c.high),
                low: Number(c.low),
                close: Number(c.close),
                volume: Number(c.volume || 0),
            }))
            .sort((a, b) => a.time - b.time);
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
): Promise<{ candles: OhlcvCandle[]; trades: PoolTradeTick[] } | null> => {
    if (!isQmsContractsConfigured()) return null;

    try {
        const client = getQmsPublicClient();
        let poolAddr: Address = pair.poolAddress;
        const baseAddr =
            pair.baseAddress === "0xnative"
                ? undefined
                : (pair.baseAddress as Address);
        const quoteAddr = pair.quoteAddress as Address;

        if (isPlaceholderAddress(poolAddr) && baseAddr && !isPlaceholderAddress(quoteAddr)) {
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

        const latestBlock = await client.getBlockNumber();
        const lookbackBlocks = 4000n;
        const fromBlock =
            latestBlock > lookbackBlocks ? latestBlock - lookbackBlocks : 0n;

        const logs = await client.getLogs({
            address: poolAddr,
            event: SWAP_EVENT,
            fromBlock,
            toBlock: latestBlock,
        });

        if (logs.length === 0) return null;

        const [token0] =
            baseAddr && !isPlaceholderAddress(quoteAddr)
                ? sortAddresses(baseAddr, quoteAddr)
                : [zeroAddress, zeroAddress];
        const isBaseToken0 = baseAddr
            ? baseAddr.toLowerCase() === token0.toLowerCase()
            : true;

        const step = TIMEFRAME_SECONDS[timeframe];
        const nowSec = Math.floor(Date.now() / 1000);
        const blockTimeSec = 10; // QMS Testnet ~10s block time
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
            const absBase =
                amtBaseRaw < 0n ? -amtBaseRaw : amtBaseRaw;
            const sizeBase =
                Number(absBase) / Math.pow(10, pair.baseDecimals);
            const volUsd = sizeBase * price;

            // In Uniswap v3, negative base delta means pool sent base out -> trader BOUGHT base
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

        const candles = Array.from(bucketMap.values()).sort(
            (a, b) => a.time - b.time,
        );
        if (candles.length < 2) return null;
        return {
            candles,
            trades: trades.reverse().slice(0, 40),
        };
    } catch (err) {
        console.warn("QMS on-chain Swap log aggregation skipped:", err);
        return null;
    }
};

export const loadChartFeed = async (
    pairId: string,
    timeframe: ChartTimeframe,
): Promise<ChartFeedResult> => {
    const pair = findCuratedPairById(pairId);

    // Custom / non-curated pair guard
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

    // 1. Try Cloudflare Workers + D1 curated OHLCV endpoint if configured
    const cfCandles = await fetchFromCloudflareApi(pair, timeframe);
    if (cfCandles && cfCandles.length > 0) {
        const last = cfCandles[cfCandles.length - 1];
        const first = cfCandles[Math.max(0, cfCandles.length - 25)];
        const changePct =
            first.open > 0 ? ((last.close - first.open) / first.open) * 100 : 0;
        const vol = cfCandles
            .slice(-24)
            .reduce((acc, c) => acc + c.volume, 0);
        return {
            supported: true,
            source: "cloudflare-d1",
            pair,
            candles: cfCandles,
            trades: [],
            lastPrice: last.close,
            change24hPct: changePct,
            volume24hUsd: vol,
        };
    }

    // 2. Try on-chain QMS Uniswap v3 pool Swap events if deployed
    const onchain = await fetchFromOnChainSwapLogs(pair, timeframe);
    if (onchain && onchain.candles.length > 0) {
        const last = onchain.candles[onchain.candles.length - 1];
        const first = onchain.candles[0];
        const changePct =
            first.open > 0 ? ((last.close - first.open) / first.open) * 100 : 0;
        const vol = onchain.candles.reduce((acc, c) => acc + c.volume, 0);
        return {
            supported: true,
            source: "onchain-logs",
            pair,
            candles: onchain.candles,
            trades: onchain.trades,
            lastPrice: last.close,
            change24hPct: changePct,
            volume24hUsd: vol,
        };
    }

    // 3. Deterministic testnet preview candles while QMS contracts await deployment
    const previewCandles = generatePreviewCandles(pair, timeframe, 160);
    const last = previewCandles[previewCandles.length - 1];
    return {
        supported: true,
        source: "preview",
        pair,
        candles: previewCandles,
        trades: [],
        lastPrice: last.close,
        change24hPct: pair.previewChange24h,
        volume24hUsd: pair.previewVolume24h,
    };
};
