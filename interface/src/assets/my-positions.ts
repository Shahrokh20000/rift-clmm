import type { Address } from "viem";
import type { AnyPublicClient } from "./clients";
import { getPoolWithDirectCall } from "./getPoolDirectly";
import { readRawSqrtPriceX96, readTickFromSlot0 } from "./readSlot0";
import { getSqrtRatioAtTick } from "./math/TickMath";
import { getActiveNetwork } from "../config/networks";
import { isPlaceholderAddress } from "../config/qmsContracts";

const abi = [
    {
        type: "function",
        name: "balanceOf",
        inputs: [{ name: "owner", type: "address", internalType: "address" }],
        outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
        stateMutability: "view",
    },
    {
        type: "function",
        name: "collect",
        inputs: [
            {
                name: "params",
                type: "tuple",
                internalType: "struct INonfungiblePositionManager.CollectParams",
                components: [
                    { name: "tokenId", type: "uint256", internalType: "uint256" },
                    { name: "recipient", type: "address", internalType: "address" },
                    { name: "amount0Max", type: "uint128", internalType: "uint128" },
                    { name: "amount1Max", type: "uint128", internalType: "uint128" },
                ],
            },
        ],
        outputs: [
            { name: "amount0", type: "uint256", internalType: "uint256" },
            { name: "amount1", type: "uint256", internalType: "uint256" },
        ],
        stateMutability: "payable",
    },
    {
        type: "function",
        name: "ownerOf",
        inputs: [{ name: "tokenId", type: "uint256", internalType: "uint256" }],
        outputs: [{ name: "", type: "address", internalType: "address" }],
        stateMutability: "view",
    },
    {
        type: "function",
        name: "positions",
        inputs: [{ name: "tokenId", type: "uint256", internalType: "uint256" }],
        outputs: [
            { name: "nonce", type: "uint96", internalType: "uint96" },
            { name: "operator", type: "address", internalType: "address" },
            { name: "token0", type: "address", internalType: "address" },
            { name: "token1", type: "address", internalType: "address" },
            { name: "fee", type: "uint24", internalType: "uint24" },
            { name: "tickLower", type: "int24", internalType: "int24" },
            { name: "tickUpper", type: "int24", internalType: "int24" },
            { name: "liquidity", type: "uint128", internalType: "uint128" },
            {
                name: "feeGrowthInside0LastX128",
                type: "uint256",
                internalType: "uint256",
            },
            {
                name: "feeGrowthInside1LastX128",
                type: "uint256",
                internalType: "uint256",
            },
            { name: "tokensOwed0", type: "uint128", internalType: "uint128" },
            { name: "tokensOwed1", type: "uint128", internalType: "uint128" },
        ],
        stateMutability: "view",
    },
    {
        type: "function",
        name: "tokenOfOwnerByIndex",
        inputs: [
            { name: "owner", type: "address", internalType: "address" },
            { name: "index", type: "uint256", internalType: "uint256" },
        ],
        outputs: [{ name: "", type: "uint256", internalType: "uint256" }],
        stateMutability: "view",
    },
    {
        type: "function",
        name: "tokenURI",
        inputs: [{ name: "tokenId", type: "uint256", internalType: "uint256" }],
        outputs: [{ name: "", type: "string", internalType: "string" }],
        stateMutability: "view",
    },
] as const;

const getPositionManagerAddress = (): Address =>
    getActiveNetwork().contracts.positionManager;

export const balanceOfNft = async (
    user: Address,
    publicClient: AnyPublicClient,
): Promise<bigint> => {
    const positionManager = getPositionManagerAddress();
    if (isPlaceholderAddress(positionManager)) return 0n;
    return await publicClient.readContract({
        abi,
        address: positionManager,
        functionName: "balanceOf",
        args: [user],
    });
};

export const tokenOfOwnerByIndex = async (
    user: Address,
    index: bigint,
    publicClient: AnyPublicClient,
): Promise<bigint> => {
    const positionManager = getPositionManagerAddress();
    return await publicClient.readContract({
        abi,
        address: positionManager,
        functionName: "tokenOfOwnerByIndex",
        args: [user, index],
    });
};

export const tokenIds = async (
    user: Address,
    publicClient: AnyPublicClient,
): Promise<bigint[]> => {
    const ids: bigint[] = [];
    const balance = await balanceOfNft(user, publicClient);
    if (balance === 0n) return ids;
    for (let i = 0n; i < balance; i++) {
        const id = await tokenOfOwnerByIndex(user, i, publicClient);
        ids.push(id);
    }
    return ids;
};

export type positionDataType = {
    tokenId: bigint;
    nonce: bigint;
    operator: Address;
    token0: Address;
    token1: Address;
    fee: number;
    tickLower: number;
    tickUpper: number;
    liquidity: bigint;
    feeGrowthInside0LastX128: bigint;
    feeGrowthInside1LastX128: bigint;
    tokensOwed0: bigint;
    tokensOwed1: bigint;
    amount0: bigint;
    amount1: bigint;
    inRange: boolean;
};

const Q96 = 2n ** 96n;

export const positionData = async (
    tokenId: bigint,
    publicClient: AnyPublicClient,
): Promise<positionDataType | null> => {
    const positionManager = getPositionManagerAddress();
    if (isPlaceholderAddress(positionManager)) return null;

    try {
        const position = await publicClient.readContract({
            abi,
            address: positionManager,
            functionName: "positions",
            args: [tokenId],
        });

        const pool = await getPoolWithDirectCall(
            position[2],
            position[3],
            position[4],
            publicClient,
        );

        const [tickCurrent, sqrtPriceX96] = await Promise.all([
            readTickFromSlot0(pool, publicClient),
            readRawSqrtPriceX96(pool, publicClient),
        ]);

        const tickLower = position[5];
        const tickUpper = position[6];
        const liquidity = position[7];

        const inRange = tickCurrent >= tickLower && tickCurrent < tickUpper;

        const sqrtPriceAX96 = getSqrtRatioAtTick(tickLower);
        const sqrtPriceBX96 = getSqrtRatioAtTick(tickUpper);

        let amount0 = 0n;
        let amount1 = 0n;

        if (sqrtPriceX96 <= sqrtPriceAX96) {
            amount0 =
                (liquidity * (sqrtPriceBX96 - sqrtPriceAX96) * Q96) /
                (sqrtPriceAX96 * sqrtPriceBX96);
            amount1 = 0n;
        } else if (sqrtPriceX96 < sqrtPriceBX96) {
            amount0 =
                (liquidity * (sqrtPriceBX96 - sqrtPriceX96) * Q96) /
                (sqrtPriceX96 * sqrtPriceBX96);
            amount1 = (liquidity * (sqrtPriceX96 - sqrtPriceAX96)) / Q96;
        } else {
            amount0 = 0n;
            amount1 = (liquidity * (sqrtPriceBX96 - sqrtPriceAX96)) / Q96;
        }

        let tokensOwed0 = position[10];
        let tokensOwed1 = position[11];

        try {
            const owner = (await publicClient.readContract({
                abi,
                address: positionManager,
                functionName: "ownerOf",
                args: [tokenId],
            })) as Address;

            const MAX_UINT128 = 2n ** 128n - 1n;

            const { result } = await publicClient.simulateContract({
                abi,
                address: positionManager,
                functionName: "collect",
                args: [
                    {
                        tokenId,
                        recipient: owner,
                        amount0Max: MAX_UINT128,
                        amount1Max: MAX_UINT128,
                    },
                ],
                account: owner,
            });

            tokensOwed0 = result[0];
            tokensOwed1 = result[1];
        } catch {
            console.warn(`Fee simulation skipped for token #${tokenId}`);
        }

        return {
            tokenId,
            nonce: position[0],
            operator: position[1],
            token0: position[2],
            token1: position[3],
            fee: position[4],
            tickLower,
            tickUpper,
            liquidity,
            feeGrowthInside0LastX128: position[8],
            feeGrowthInside1LastX128: position[9],
            tokensOwed0,
            tokensOwed1,
            amount0,
            amount1,
            inRange,
        };
    } catch (e) {
        console.warn(`Failed to fetch position data for token #${tokenId}`, e);
        return null;
    }
};

export const positionsData = async (
    user: Address,
    publicClient: AnyPublicClient,
): Promise<positionDataType[]> => {
    const datas: positionDataType[] = [];
    const ids = await tokenIds(user, publicClient);
    if (ids.length === 0) return datas;
    for (const id of ids) {
        const position = await positionData(id, publicClient);
        if (position !== null) {
            datas.push(position);
        }
    }
    return datas;
};

export const positionSvg = async (
    tokenId: bigint,
    publicClient: AnyPublicClient,
): Promise<string | null> => {
    const positionManager = getPositionManagerAddress();
    if (isPlaceholderAddress(positionManager)) return null;
    try {
        const uri = await publicClient.readContract({
            abi,
            address: positionManager,
            functionName: "tokenURI",
            args: [tokenId],
        });
        const json = atob(uri.split(",")[1]);
        const metadata = JSON.parse(json);
        return metadata.image;
    } catch {
        console.warn(`Failed to fetch SVG for token #${tokenId}`);
        return null;
    }
};

export type nftSvg = string;

export const positionsSvg = async (
    user: Address,
    publicClient: AnyPublicClient,
): Promise<nftSvg[]> => {
    const images: nftSvg[] = [];
    const ids = await tokenIds(user, publicClient);
    if (ids.length === 0) return images;
    for (const id of ids) {
        const image = await positionSvg(id, publicClient);
        if (image !== null) {
            images.push(image);
        }
    }
    return images;
};
