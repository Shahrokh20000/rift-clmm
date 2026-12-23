// ============================================================================
// pools.ts — Curated QMS Testnet 2 (Chain ID 19480) Uniswap V3 Pools Registry
// ============================================================================

export const QMS_RPC_URL = "https://rpc.testnet.qms.finance";

export interface CuratedPoolDef {
    id: string;
    baseSymbol: string;
    quoteSymbol: string;
    baseAddress: string;
    quoteAddress: string;
    baseDecimals: number;
    quoteDecimals: number;
    fee: number;
    poolAddress: string;
    isBaseToken0: boolean;
    deployBlock: number;
}

export const CURATED_POOLS: readonly CuratedPoolDef[] = [
    {
        id: "QMS-USDC",
        baseSymbol: "QMS",
        quoteSymbol: "USDC",
        baseAddress: "0x3878f7c507B84DE5730EcdF3D504893a30f3eF81", // WQMS
        quoteAddress: "0x70B24C4cb04c3c19490fcB918bEC9aEd0d185397", // USDC
        baseDecimals: 18,
        quoteDecimals: 6,
        fee: 3000,
        poolAddress: "0x39c6ea695cf37129D8c15922d957598283A24693",
        isBaseToken0: true,
        deployBlock: 203912,
    },
    {
        id: "WETH-USDC",
        baseSymbol: "WETH",
        quoteSymbol: "USDC",
        baseAddress: "0x665F3F901FF12c71974e4d024376F07BB5Fb52f7",
        quoteAddress: "0x70B24C4cb04c3c19490fcB918bEC9aEd0d185397",
        baseDecimals: 18,
        quoteDecimals: 6,
        fee: 500,
        poolAddress: "0x41492A8E38753fF4926748Fe771165edAB260A21",
        isBaseToken0: true,
        deployBlock: 203912,
    },
    {
        id: "WBTC-USDC",
        baseSymbol: "WBTC",
        quoteSymbol: "USDC",
        baseAddress: "0x0212C73EA46BD1B6040706ac954B185B2D9Cb692",
        quoteAddress: "0x70B24C4cb04c3c19490fcB918bEC9aEd0d185397",
        baseDecimals: 8,
        quoteDecimals: 6,
        fee: 500,
        poolAddress: "0xfBCDa32B9F13384257d82bE183199e2d04D5CCFb",
        isBaseToken0: true,
        deployBlock: 203912,
    },
    {
        id: "USDT-USDC",
        baseSymbol: "USDT",
        quoteSymbol: "USDC",
        baseAddress: "0x167035f8166d3Fed648ffFf96f345147B6E178B3",
        quoteAddress: "0x70B24C4cb04c3c19490fcB918bEC9aEd0d185397",
        baseDecimals: 6,
        quoteDecimals: 6,
        fee: 500,
        poolAddress: "0x6A64F0A7abd8732819756742561b49CaB1886382",
        isBaseToken0: true,
        deployBlock: 203912,
    },
];
