// ============================================================================
// pools.ts — Curated QMS Testnet 2 (Chain ID 19480) Canonical V3 Pools Registry
// ============================================================================
// All tokens aligned with canonical QMS Testnet 2 / https://testnet.qwap.xyz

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
        baseAddress: "0x9AA510295aC664A3d5A3182a3eFe959DE2B12c34", // Canonical WQMS
        quoteAddress: "0xDd4D61DF875cc613E1372c78827a5F4C2741bf11", // Canonical USDC
        baseDecimals: 18,
        quoteDecimals: 6,
        fee: 3000,
        poolAddress: "0x32dECBC6a6C61c8479C454Cfc6e47d00188A20b2",
        isBaseToken0: true,
        deployBlock: 208074,
    },
    {
        id: "WETH-USDC",
        baseSymbol: "WETH",
        quoteSymbol: "USDC",
        baseAddress: "0x43D7c8434A5290a32C8725224870ad6f85132a31", // Canonical WETH
        quoteAddress: "0xDd4D61DF875cc613E1372c78827a5F4C2741bf11", // Canonical USDC
        baseDecimals: 18,
        quoteDecimals: 6,
        fee: 500,
        poolAddress: "0x12CD27cd171354244aADF34ebc170cC55005ff7c",
        isBaseToken0: true,
        deployBlock: 208074,
    },
    {
        id: "WBTC-USDC",
        baseSymbol: "WBTC",
        quoteSymbol: "USDC",
        baseAddress: "0x5eBfE302200a5b22E182a5C0D10444Fe44b2A678", // Canonical WBTC
        quoteAddress: "0xDd4D61DF875cc613E1372c78827a5F4C2741bf11", // Canonical USDC
        baseDecimals: 8,
        quoteDecimals: 6,
        fee: 500,
        poolAddress: "0x0c7E72E3757CBf563aBd6215f06596826574C4bc",
        isBaseToken0: true,
        deployBlock: 208074,
    },
    {
        id: "USDT-USDC",
        baseSymbol: "USDT",
        quoteSymbol: "USDC",
        baseAddress: "0x5D1386fC130143F92511bC2D18124D3E414ed429", // Canonical USDT
        quoteAddress: "0xDd4D61DF875cc613E1372c78827a5F4C2741bf11", // Canonical USDC
        baseDecimals: 6,
        quoteDecimals: 6,
        fee: 500,
        poolAddress: "0x12896153EBC144B992801eb82EB13FEBeec737d2",
        isBaseToken0: true,
        deployBlock: 208074,
    },
];
