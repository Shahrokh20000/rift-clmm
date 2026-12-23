-- Rift DEX QMS Testnet 2 (Chain ID 19480) — Curated OHLCV & Swap Indexer Schema
-- Optimized for Cloudflare D1 Free Tier ($0/month)

CREATE TABLE IF NOT EXISTS sync_state (
    pool_address TEXT PRIMARY KEY,
    last_block INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS swaps (
    tx_hash TEXT NOT NULL,
    log_index INTEGER NOT NULL,
    pool_address TEXT NOT NULL,
    pair_id TEXT NOT NULL,
    block_number INTEGER NOT NULL,
    timestamp INTEGER NOT NULL,
    price REAL NOT NULL,
    size_base REAL NOT NULL,
    volume_usd REAL NOT NULL,
    side TEXT NOT NULL,
    PRIMARY KEY (tx_hash, log_index)
);

CREATE INDEX IF NOT EXISTS idx_swaps_pair_ts ON swaps(pair_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS candles (
    pair_id TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    time INTEGER NOT NULL,
    open REAL NOT NULL,
    high REAL NOT NULL,
    low REAL NOT NULL,
    close REAL NOT NULL,
    volume REAL NOT NULL,
    PRIMARY KEY (pair_id, timeframe, time)
);

CREATE INDEX IF NOT EXISTS idx_candles_pair_tf_time ON candles(pair_id, timeframe, time DESC);
