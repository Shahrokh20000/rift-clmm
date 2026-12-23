// ============================================================================
// Rift DEX QMS Testnet 2 — Cloudflare Worker + D1 Curated OHLCV Indexer
// ============================================================================
// Indexes ONLY curated QMS Uniswap V3 pools via a 1-minute Cron trigger (~1,440
// RPC reads/day total) and serves edge-cached OHLCV candles + live Swap tape
// from Cloudflare D1 Free Tier ($0/month).

import { CURATED_POOLS, QMS_RPC_URL, type CuratedPoolDef } from "./pools";

export interface Env {
    DB: D1Database;
    QMS_RPC_URL?: string;
}

const SWAP_TOPIC0 =
    "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
const SLOT0_SELECTOR = "0x3850c7bd";

const TIMEFRAMES: ReadonlyArray<{ tf: string; sec: number }> = [
    { tf: "1m", sec: 60 },
    { tf: "5m", sec: 300 },
    { tf: "15m", sec: 900 },
    { tf: "1h", sec: 3600 },
    { tf: "4h", sec: 14400 },
    { tf: "1d", sec: 86400 },
];

const VALID_TFS = new Set(TIMEFRAMES.map((t) => t.tf));

const CORS_HEADERS: Record<string, string> = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
};

const jsonResponse = (
    body: unknown,
    status = 200,
    cacheSeconds = 0,
): Response => {
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        ...CORS_HEADERS,
    };
    if (cacheSeconds > 0) {
        headers["Cache-Control"] =
            `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}`;
    } else {
        headers["Cache-Control"] = "no-store";
    }
    return new Response(JSON.stringify(body), { status, headers });
};

interface RpcLog {
    address: string;
    topics: string[];
    data: string;
    blockNumber: string;
    transactionHash: string;
    logIndex: string;
}

const rpcCall = async <T>(
    rpcUrl: string,
    method: string,
    params: unknown[],
): Promise<T> => {
    const res = await fetch(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    if (!res.ok) {
        throw new Error(`RPC HTTP ${res.status} for ${method}`);
    }
    const payload = (await res.json()) as {
        result?: T;
        error?: { message?: string };
    };
    if (payload.error) {
        throw new Error(payload.error.message || `RPC error on ${method}`);
    }
    return payload.result as T;
};

const decodeInt256Word = (hexNoPrefix: string, wordIndex: number): bigint => {
    const slice = hexNoPrefix.slice(wordIndex * 64, (wordIndex + 1) * 64);
    const val = BigInt("0x" + (slice || "0"));
    const signBit = 1n << 255n;
    return val >= signBit ? val - (1n << 256n) : val;
};

const decodeUintWord = (hexNoPrefix: string, wordIndex: number): bigint => {
    const slice = hexNoPrefix.slice(wordIndex * 64, (wordIndex + 1) * 64);
    return BigInt("0x" + (slice || "0"));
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
    const rawToken1PerToken0 = ratio * ratio;
    const dec0 = isBaseToken0 ? baseDecimals : quoteDecimals;
    const dec1 = isBaseToken0 ? quoteDecimals : baseDecimals;
    const adjusted = rawToken1PerToken0 * Math.pow(10, dec0 - dec1);
    if (!Number.isFinite(adjusted) || adjusted <= 0) return 0;
    return isBaseToken0 ? adjusted : 1 / adjusted;
};

const readPoolSpotPrice = async (
    rpcUrl: string,
    pool: CuratedPoolDef,
): Promise<number> => {
    try {
        const data = await rpcCall<string>(rpcUrl, "eth_call", [
            { to: pool.poolAddress, data: SLOT0_SELECTOR },
            "latest",
        ]);
        const clean = data.startsWith("0x") ? data.slice(2) : data;
        if (clean.length < 64) return 0;
        const sqrtPriceX96 = decodeUintWord(clean, 0);
        return sqrtPriceX96ToHumanPrice(
            sqrtPriceX96,
            pool.baseDecimals,
            pool.quoteDecimals,
            pool.isBaseToken0,
        );
    } catch {
        return 0;
    }
};

const getBlockTimestamp = async (
    rpcUrl: string,
    blockNum: number,
    cache: Map<number, number>,
): Promise<number> => {
    const cached = cache.get(blockNum);
    if (cached !== undefined) return cached;
    try {
        const blk = await rpcCall<{ timestamp?: string } | null>(
            rpcUrl,
            "eth_getBlockByNumber",
            [`0x${blockNum.toString(16)}`, false],
        );
        const ts = blk?.timestamp
            ? Number(BigInt(blk.timestamp))
            : Math.floor(Date.now() / 1000);
        cache.set(blockNum, ts);
        return ts;
    } catch {
        return Math.floor(Date.now() / 1000);
    }
};

const upsertCandleTick = async (
    db: D1Database,
    pairId: string,
    timestampSec: number,
    price: number,
    volumeUsd: number,
): Promise<void> => {
    if (!Number.isFinite(price) || price <= 0) return;

    const stmts: D1PreparedStatement[] = [];
    for (const { tf, sec } of TIMEFRAMES) {
        const bucket = Math.floor(timestampSec / sec) * sec;
        stmts.push(
            db
                .prepare(
                    `INSERT INTO candles (pair_id, timeframe, time, open, high, low, close, volume)
                     VALUES (?1, ?2, ?3, ?4, ?4, ?4, ?4, ?5)
                     ON CONFLICT(pair_id, timeframe, time) DO UPDATE SET
                       high = MAX(candles.high, excluded.high),
                       low = MIN(candles.low, excluded.low),
                       close = excluded.close,
                       volume = candles.volume + excluded.volume`,
                )
                .bind(pairId, tf, bucket, price, volumeUsd),
        );
    }
    await db.batch(stmts);
};

export const syncAllPools = async (
    env: Env,
): Promise<{
    latestBlock: number;
    indexedSwaps: number;
    syncedPools: number;
}> => {
    const rpcUrl = env.QMS_RPC_URL || QMS_RPC_URL;
    const latestHex = await rpcCall<string>(rpcUrl, "eth_blockNumber", []);
    const latestBlock = Number(BigInt(latestHex));
    const nowSec = Math.floor(Date.now() / 1000);
    const blockTsCache = new Map<number, number>();

    let indexedSwaps = 0;
    let syncedPools = 0;

    for (const pool of CURATED_POOLS) {
        const addrLower = pool.poolAddress.toLowerCase();
        const stateRow = await env.DB.prepare(
            "SELECT last_block FROM sync_state WHERE pool_address = ?1",
        )
            .bind(addrLower)
            .first<{ last_block: number }>();

        let fromBlock = stateRow
            ? stateRow.last_block + 1
            : Math.max(pool.deployBlock, latestBlock - 2000);

        if (fromBlock > latestBlock) {
            // Still record current spot heartbeat tick so active candle tracks live time
            const spot = await readPoolSpotPrice(rpcUrl, pool);
            if (spot > 0) {
                await upsertCandleTick(env.DB, pool.id, nowSec, spot, 0);
            }
            syncedPools++;
            continue;
        }

        // Chunk getLogs into max 1500-block ranges to respect RPC limits
        const MAX_SPAN = 1500;
        let cursor = fromBlock;
        while (cursor <= latestBlock) {
            const toBlock = Math.min(latestBlock, cursor + MAX_SPAN - 1);
            const logs = await rpcCall<RpcLog[]>(rpcUrl, "eth_getLogs", [
                {
                    address: pool.poolAddress,
                    topics: [SWAP_TOPIC0],
                    fromBlock: `0x${cursor.toString(16)}`,
                    toBlock: `0x${toBlock.toString(16)}`,
                },
            ]);

            for (const log of logs) {
                const cleanData = log.data.startsWith("0x")
                    ? log.data.slice(2)
                    : log.data;
                if (cleanData.length < 64 * 5) continue;

                const amount0 = decodeInt256Word(cleanData, 0);
                const amount1 = decodeInt256Word(cleanData, 1);
                const sqrtPriceX96 = decodeUintWord(cleanData, 2);

                const price = sqrtPriceX96ToHumanPrice(
                    sqrtPriceX96,
                    pool.baseDecimals,
                    pool.quoteDecimals,
                    pool.isBaseToken0,
                );
                if (price <= 0) continue;

                const amtBaseRaw = pool.isBaseToken0 ? amount0 : amount1;
                const absBase = amtBaseRaw < 0n ? -amtBaseRaw : amtBaseRaw;
                const sizeBase =
                    Number(absBase) / Math.pow(10, pool.baseDecimals);
                const volumeUsd = sizeBase * price;
                const side = amtBaseRaw < 0n ? "buy" : "sell";
                const blkNum = Number(BigInt(log.blockNumber));
                const logIdx = Number(BigInt(log.logIndex));
                const ts = await getBlockTimestamp(rpcUrl, blkNum, blockTsCache);

                const inserted = await env.DB.prepare(
                    `INSERT OR IGNORE INTO swaps
                     (tx_hash, log_index, pool_address, pair_id, block_number, timestamp, price, size_base, volume_usd, side)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
                )
                    .bind(
                        log.transactionHash.toLowerCase(),
                        logIdx,
                        addrLower,
                        pool.id,
                        blkNum,
                        ts,
                        price,
                        sizeBase,
                        volumeUsd,
                        side,
                    )
                    .run();

                if (inserted.meta.changes > 0) {
                    await upsertCandleTick(
                        env.DB,
                        pool.id,
                        ts,
                        price,
                        volumeUsd,
                    );
                    indexedSwaps++;
                }
            }

            cursor = toBlock + 1;
        }

        // Also ensure at least the current spot price candle exists
        const spot = await readPoolSpotPrice(rpcUrl, pool);
        if (spot > 0) {
            await upsertCandleTick(env.DB, pool.id, nowSec, spot, 0);
        }

        await env.DB.prepare(
            `INSERT INTO sync_state (pool_address, last_block, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(pool_address) DO UPDATE SET
               last_block = excluded.last_block,
               updated_at = excluded.updated_at`,
        )
            .bind(addrLower, latestBlock, nowSec)
            .run();

        syncedPools++;
    }

    return { latestBlock, indexedSwaps, syncedPools };
};

let lastManualSyncMs = 0;

export default {
    async scheduled(
        _event: ScheduledEvent,
        env: Env,
        ctx: ExecutionContext,
    ): Promise<void> {
        ctx.waitUntil(syncAllPools(env));
    },

    async fetch(request: Request, env: Env): Promise<Response> {
        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: CORS_HEADERS });
        }

        const url = new URL(request.url);
        const path = url.pathname.replace(/\/+$/, "") || "/";

        try {
            if (path === "/" || path === "/health") {
                const counts = await env.DB.prepare(
                    `SELECT
                       (SELECT COUNT(*) FROM swaps) AS total_swaps,
                       (SELECT COUNT(*) FROM candles) AS total_candles,
                       (SELECT MAX(last_block) FROM sync_state) AS latest_synced_block`,
                ).first<{
                    total_swaps: number;
                    total_candles: number;
                    latest_synced_block: number | null;
                }>();
                return jsonResponse(
                    {
                        ok: true,
                        service: "rift-qms-indexer",
                        chainId: 19480,
                        curatedPairs: CURATED_POOLS.map((p) => p.id),
                        latestSyncedBlock: counts?.latest_synced_block ?? 0,
                        totalSwaps: counts?.total_swaps ?? 0,
                        totalCandles: counts?.total_candles ?? 0,
                    },
                    200,
                    5,
                );
            }

            if (path === "/sync" && request.method === "POST") {
                const nowMs = Date.now();
                if (nowMs - lastManualSyncMs < 2500) {
                    return jsonResponse({ ok: true, throttled: true }, 200, 0);
                }
                lastManualSyncMs = nowMs;
                const result = await syncAllPools(env);
                return jsonResponse({ ok: true, ...result }, 200, 0);
            }

            if (path === "/markets") {
                const since24h = Math.floor(Date.now() / 1000) - 86400;
                const markets = await Promise.all(
                    CURATED_POOLS.map(async (p) => {
                        const latest = await env.DB.prepare(
                            `SELECT close FROM candles WHERE pair_id = ?1 AND timeframe = '1m' ORDER BY time DESC LIMIT 1`,
                        )
                            .bind(p.id)
                            .first<{ close: number }>();

                        const open24h = await env.DB.prepare(
                            `SELECT open FROM candles WHERE pair_id = ?1 AND timeframe = '1h' AND time >= ?2 ORDER BY time ASC LIMIT 1`,
                        )
                            .bind(p.id, since24h)
                            .first<{ open: number }>();

                        const volRow = await env.DB.prepare(
                            `SELECT COALESCE(SUM(volume_usd), 0) AS vol FROM swaps WHERE pair_id = ?1 AND timestamp >= ?2`,
                        )
                            .bind(p.id, since24h)
                            .first<{ vol: number }>();

                        const price = latest?.close ?? 0;
                        const first = open24h?.open ?? price;
                        const change24hPct =
                            first > 0 ? ((price - first) / first) * 100 : 0;

                        return {
                            id: p.id,
                            baseSymbol: p.baseSymbol,
                            quoteSymbol: p.quoteSymbol,
                            fee: p.fee,
                            poolAddress: p.poolAddress,
                            price,
                            change24hPct,
                            volume24hUsd: volRow?.vol ?? 0,
                        };
                    }),
                );
                return jsonResponse({ ok: true, markets }, 200, 10);
            }

            if (path === "/candles") {
                const pairParam = (url.searchParams.get("pair") || "").toUpperCase();
                const tf = (url.searchParams.get("tf") || "1h").toLowerCase();
                const limit = Math.min(
                    500,
                    Math.max(10, Number(url.searchParams.get("limit") || "200")),
                );

                const pool = CURATED_POOLS.find((p) => p.id === pairParam);
                if (!pool) {
                    return jsonResponse(
                        {
                            supported: false,
                            error: "Custom pairs are not supported yet",
                        },
                        400,
                        0,
                    );
                }

                if (!VALID_TFS.has(tf)) {
                    return jsonResponse(
                        { error: `Invalid timeframe: ${tf}` },
                        400,
                        0,
                    );
                }

                const rows = await env.DB.prepare(
                    `SELECT time, open, high, low, close, volume
                     FROM candles
                     WHERE pair_id = ?1 AND timeframe = ?2
                     ORDER BY time DESC
                     LIMIT ?3`,
                )
                    .bind(pool.id, tf, limit)
                    .all<{
                        time: number;
                        open: number;
                        high: number;
                        low: number;
                        close: number;
                        volume: number;
                    }>();

                const tradeRows = await env.DB.prepare(
                    `SELECT price, size_base AS sizeBase, side, timestamp, tx_hash AS txHash
                     FROM swaps
                     WHERE pair_id = ?1
                     ORDER BY timestamp DESC, log_index DESC
                     LIMIT 40`,
                )
                    .bind(pool.id)
                    .all<{
                        price: number;
                        sizeBase: number;
                        side: "buy" | "sell";
                        timestamp: number;
                        txHash: string;
                    }>();

                const candles = (rows.results || []).reverse();
                const trades = tradeRows.results || [];
                const since24h = Math.floor(Date.now() / 1000) - 86400;
                const volRow = await env.DB.prepare(
                    `SELECT COALESCE(SUM(volume_usd), 0) AS vol FROM swaps WHERE pair_id = ?1 AND timestamp >= ?2`,
                )
                    .bind(pool.id, since24h)
                    .first<{ vol: number }>();

                const lastPrice =
                    candles.length > 0 ? candles[candles.length - 1].close : 0;
                const firstPrice = candles.length > 0 ? candles[0].open : lastPrice;
                const change24hPct =
                    firstPrice > 0
                        ? ((lastPrice - firstPrice) / firstPrice) * 100
                        : 0;

                return jsonResponse(
                    {
                        supported: true,
                        source: "cloudflare-d1",
                        pair: pool.id,
                        timeframe: tf,
                        poolAddress: pool.poolAddress,
                        lastPrice,
                        change24hPct,
                        volume24hUsd: volRow?.vol ?? 0,
                        candles,
                        trades,
                    },
                    200,
                    10,
                );
            }

            if (path === "/trades") {
                const pairParam = (url.searchParams.get("pair") || "").toUpperCase();
                const limit = Math.min(
                    100,
                    Math.max(1, Number(url.searchParams.get("limit") || "40")),
                );
                const pool = CURATED_POOLS.find((p) => p.id === pairParam);
                if (!pool) {
                    return jsonResponse(
                        {
                            supported: false,
                            error: "Custom pairs are not supported yet",
                        },
                        400,
                        0,
                    );
                }
                const rows = await env.DB.prepare(
                    `SELECT price, size_base AS sizeBase, side, timestamp, tx_hash AS txHash
                     FROM swaps
                     WHERE pair_id = ?1
                     ORDER BY timestamp DESC, log_index DESC
                     LIMIT ?2`,
                )
                    .bind(pool.id, limit)
                    .all();
                return jsonResponse(
                    { ok: true, pair: pool.id, trades: rows.results || [] },
                    200,
                    5,
                );
            }

            return jsonResponse({ error: "Not found" }, 404, 0);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : String(err);
            return jsonResponse({ ok: false, error: message }, 500, 0);
        }
    },
};
