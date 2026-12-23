// ============================================================================
// indicators.ts — Pure TypeScript Technical Indicators for Lightweight Charts
// ============================================================================

import type { UTCTimestamp } from "lightweight-charts";

export interface OhlcvCandle {
    time: UTCTimestamp;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
}

export interface LinePoint {
    time: UTCTimestamp;
    value: number;
}

export interface BollingerResult {
    upper: LinePoint[];
    middle: LinePoint[];
    lower: LinePoint[];
}

export const calculateSMA = (
    candles: OhlcvCandle[],
    period: number,
): LinePoint[] => {
    if (period <= 0 || candles.length < period) return [];
    const out: LinePoint[] = [];
    let rollingSum = 0;

    for (let i = 0; i < candles.length; i++) {
        rollingSum += candles[i].close;
        if (i >= period) {
            rollingSum -= candles[i - period].close;
        }
        if (i >= period - 1) {
            out.push({
                time: candles[i].time,
                value: rollingSum / period,
            });
        }
    }
    return out;
};

export const calculateEMA = (
    candles: OhlcvCandle[],
    period: number,
): LinePoint[] => {
    if (period <= 0 || candles.length < period) return [];
    const out: LinePoint[] = [];
    const k = 2 / (period + 1);

    let sum = 0;
    for (let i = 0; i < period; i++) {
        sum += candles[i].close;
    }
    let prevEma = sum / period;
    out.push({ time: candles[period - 1].time, value: prevEma });

    for (let i = period; i < candles.length; i++) {
        prevEma = candles[i].close * k + prevEma * (1 - k);
        out.push({ time: candles[i].time, value: prevEma });
    }
    return out;
};

export const calculateBollingerBands = (
    candles: OhlcvCandle[],
    period = 20,
    stdDevMultiplier = 2,
): BollingerResult => {
    const upper: LinePoint[] = [];
    const middle: LinePoint[] = [];
    const lower: LinePoint[] = [];

    if (period <= 1 || candles.length < period) {
        return { upper, middle, lower };
    }

    for (let i = period - 1; i < candles.length; i++) {
        let sum = 0;
        for (let j = i - period + 1; j <= i; j++) {
            sum += candles[j].close;
        }
        const mean = sum / period;

        let varianceSum = 0;
        for (let j = i - period + 1; j <= i; j++) {
            const diff = candles[j].close - mean;
            varianceSum += diff * diff;
        }
        const stdDev = Math.sqrt(varianceSum / period);

        const t = candles[i].time;
        middle.push({ time: t, value: mean });
        upper.push({ time: t, value: mean + stdDevMultiplier * stdDev });
        lower.push({ time: t, value: mean - stdDevMultiplier * stdDev });
    }

    return { upper, middle, lower };
};

export const calculateVWAP = (candles: OhlcvCandle[]): LinePoint[] => {
    if (candles.length === 0) return [];
    const out: LinePoint[] = [];
    let cumPv = 0;
    let cumVol = 0;

    for (const c of candles) {
        const typicalPrice = (c.high + c.low + c.close) / 3;
        const vol = Math.max(c.volume, 0.0001);
        cumPv += typicalPrice * vol;
        cumVol += vol;
        out.push({
            time: c.time,
            value: cumPv / cumVol,
        });
    }
    return out;
};
