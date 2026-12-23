import {
    encodeFunctionData,
    type Address,
    maxUint128,
    parseEventLogs,
} from "viem";
import type { AnyPublicClient, AnyWalletClient } from "./clients";
import { sortAddresses } from "./math/sortAddress";
import { getPoolWithDirectCall } from "./getPoolDirectly";
import {
    getActiveChainKey,
    getActiveNetwork,
    isContractsReadyForActiveChain,
} from "../config/networks";
import { qmsTestnetChain } from "../config/qmsContracts";
import { showLog } from "./log";

export const NATIVE_TOKEN = "0xnative";

export const abi = [
    {
        type: "function",
        name: "burn",
        inputs: [{ name: "tokenId", type: "uint256", internalType: "uint256" }],
        outputs: [],
        stateMutability: "payable",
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
        name: "createAndInitializePoolIfNecessary",
        inputs: [
            { name: "token0", type: "address", internalType: "address" },
            { name: "token1", type: "address", internalType: "address" },
            { name: "fee", type: "uint24", internalType: "uint24" },
            { name: "sqrtPriceX96", type: "uint160", internalType: "uint160" },
        ],
        outputs: [{ name: "pool", type: "address", internalType: "address" }],
        stateMutability: "payable",
    },
    {
        type: "function",
        name: "decreaseLiquidity",
        inputs: [
            {
                name: "params",
                type: "tuple",
                internalType:
                    "struct INonfungiblePositionManager.DecreaseLiquidityParams",
                components: [
                    { name: "tokenId", type: "uint256", internalType: "uint256" },
                    { name: "liquidity", type: "uint128", internalType: "uint128" },
                    { name: "amount0Min", type: "uint256", internalType: "uint256" },
                    { name: "amount1Min", type: "uint256", internalType: "uint256" },
                    { name: "deadline", type: "uint256", internalType: "uint256" },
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
        name: "increaseLiquidity",
        inputs: [
            {
                name: "params",
                type: "tuple",
                internalType:
                    "struct INonfungiblePositionManager.IncreaseLiquidityParams",
                components: [
                    { name: "tokenId", type: "uint256", internalType: "uint256" },
                    {
                        name: "amount0Desired",
                        type: "uint256",
                        internalType: "uint256",
                    },
                    {
                        name: "amount1Desired",
                        type: "uint256",
                        internalType: "uint256",
                    },
                    { name: "amount0Min", type: "uint256", internalType: "uint256" },
                    { name: "amount1Min", type: "uint256", internalType: "uint256" },
                    { name: "deadline", type: "uint256", internalType: "uint256" },
                ],
            },
        ],
        outputs: [
            { name: "liquidity", type: "uint128", internalType: "uint128" },
            { name: "amount0", type: "uint256", internalType: "uint256" },
            { name: "amount1", type: "uint256", internalType: "uint256" },
        ],
        stateMutability: "payable",
    },
    {
        type: "function",
        name: "mint",
        inputs: [
            {
                name: "params",
                type: "tuple",
                internalType: "struct INonfungiblePositionManager.MintParams",
                components: [
                    { name: "token0", type: "address", internalType: "address" },
                    { name: "token1", type: "address", internalType: "address" },
                    { name: "fee", type: "uint24", internalType: "uint24" },
                    { name: "tickLower", type: "int24", internalType: "int24" },
                    { name: "tickUpper", type: "int24", internalType: "int24" },
                    {
                        name: "amount0Desired",
                        type: "uint256",
                        internalType: "uint256",
                    },
                    {
                        name: "amount1Desired",
                        type: "uint256",
                        internalType: "uint256",
                    },
                    { name: "amount0Min", type: "uint256", internalType: "uint256" },
                    { name: "amount1Min", type: "uint256", internalType: "uint256" },
                    { name: "recipient", type: "address", internalType: "address" },
                    { name: "deadline", type: "uint256", internalType: "uint256" },
                ],
            },
        ],
        outputs: [
            { name: "tokenId", type: "uint256", internalType: "uint256" },
            { name: "liquidity", type: "uint128", internalType: "uint128" },
            { name: "amount0", type: "uint256", internalType: "uint256" },
            { name: "amount1", type: "uint256", internalType: "uint256" },
        ],
        stateMutability: "payable",
    },
    {
        type: "function",
        name: "multicall",
        inputs: [{ name: "data", type: "bytes[]", internalType: "bytes[]" }],
        outputs: [
            { name: "results", type: "bytes[]", internalType: "bytes[]" },
        ],
        stateMutability: "payable",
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
        name: "refundETH",
        inputs: [],
        outputs: [],
        stateMutability: "payable",
    },
    {
        type: "event",
        name: "IncreaseLiquidity",
        inputs: [
            {
                name: "tokenId",
                type: "uint256",
                indexed: true,
                internalType: "uint256",
            },
            {
                name: "liquidity",
                type: "uint128",
                indexed: false,
                internalType: "uint128",
            },
            {
                name: "amount0",
                type: "uint256",
                indexed: false,
                internalType: "uint256",
            },
            {
                name: "amount1",
                type: "uint256",
                indexed: false,
                internalType: "uint256",
            },
        ],
        anonymous: false,
    },
] as const;

const writePositionManager = async (
    signClient: AnyWalletClient,
    req: {
        address: Address;
        functionName:
            | "createAndInitializePoolIfNecessary"
            | "mint"
            | "increaseLiquidity"
            | "collect"
            | "multicall";
        args: readonly unknown[];
        value?: bigint;
        gas?: bigint;
    },
): Promise<`0x${string}`> => {
    if (getActiveChainKey() === "qms") {
        const wallet = signClient as unknown as {
            account?: unknown;
            writeContract: (
                params: Record<string, unknown>,
            ) => Promise<`0x${string}`>;
        };
        return await wallet.writeContract({
            abi,
            address: req.address,
            functionName: req.functionName,
            args: req.args,
            value: req.value,
            chain: qmsTestnetChain,
            account: wallet.account,
        });
    }
    const seismicSigner = signClient as unknown as {
        writeContract: (
            params: Record<string, unknown>,
        ) => Promise<`0x${string}`>;
    };
    return await seismicSigner.writeContract({
        abi,
        address: req.address,
        functionName: req.functionName,
        args: req.args,
        value: req.value,
        gas: req.gas,
    });
};

const ensureContractsReady = () => {
    if (!isContractsReadyForActiveChain()) {
        showLog(
            "QMS contracts not configured yet. Paste deployed addresses in src/config/qmsContracts.ts.",
            "error",
        );
        throw new Error("QMS contracts not configured yet");
    }
};

export const createPool = async (
    addressA: string,
    addressB: string,
    fee: number,
    sqrtPriceX96: bigint,
    signClient: AnyWalletClient,
    publicClient: AnyPublicClient,
): Promise<{ poolAddress: Address; txHash: `0x${string}` } | null> => {
    ensureContractsReady();
    const { positionManager, wrappedNative } = getActiveNetwork().contracts;

    const actualA =
        addressA === NATIVE_TOKEN ? wrappedNative : (addressA as Address);
    const actualB =
        addressB === NATIVE_TOKEN ? wrappedNative : (addressB as Address);
    const [token0, token1] = sortAddresses(actualA, actualB);

    try {
        const hash = await writePositionManager(signClient, {
            address: positionManager,
            functionName: "createAndInitializePoolIfNecessary",
            args: [token0, token1, fee, sqrtPriceX96],
            gas: 15000000n,
        });

        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status === "reverted") {
            console.error("Pool creation reverted!", receipt);
            throw new Error("Transaction reverted");
        }
        const poolAddress = await getPoolWithDirectCall(
            token0,
            token1,
            fee,
            publicClient,
        );
        return {
            poolAddress,
            txHash: receipt.transactionHash,
        };
    } catch (e) {
        console.error("pool creation failed : ", e);
        throw e;
    }
};

type MintParams = {
    token0: Address;
    token1: Address;
    fee: number;
    tickLower: number;
    tickUpper: number;
    amount0Desired: bigint;
    amount1Desired: bigint;
    amount0Min: bigint;
    amount1Min: bigint;
    recipient: Address;
    deadline: bigint;
};

export const mint = async (
    tokenA: string,
    tokenB: string,
    fee: number,
    tickLower: number,
    tickUpper: number,
    amountADesired: bigint,
    amountBDesired: bigint,
    amountAMin: bigint,
    amountBMin: bigint,
    recipient: Address,
    deadline: bigint,
    publicClient: AnyPublicClient,
    signClient: AnyWalletClient,
): Promise<{ tokenId: bigint; txHash: `0x${string}` } | null> => {
    ensureContractsReady();
    const { positionManager, wrappedNative } = getActiveNetwork().contracts;

    const isNativeA = tokenA === NATIVE_TOKEN;
    const isNativeB = tokenB === NATIVE_TOKEN;
    const actualTokenA = isNativeA ? wrappedNative : (tokenA as Address);
    const actualTokenB = isNativeB ? wrappedNative : (tokenB as Address);

    const nativeValue = isNativeA
        ? amountADesired
        : isNativeB
          ? amountBDesired
          : 0n;

    const [token0, token1] = sortAddresses(actualTokenA, actualTokenB);
    let amount0Desired: bigint;
    let amount0Min: bigint;
    let amount1Desired: bigint;
    let amount1Min: bigint;

    if (actualTokenA.toLowerCase() === token0.toLowerCase()) {
        [amount0Desired, amount0Min, amount1Desired, amount1Min] = [
            amountADesired,
            amountAMin,
            amountBDesired,
            amountBMin,
        ];
    } else {
        [amount0Desired, amount0Min, amount1Desired, amount1Min] = [
            amountBDesired,
            amountBMin,
            amountADesired,
            amountAMin,
        ];
    }

    const params: MintParams = {
        token0,
        token1,
        fee,
        tickLower,
        tickUpper,
        amount0Desired,
        amount1Desired,
        amount0Min,
        amount1Min,
        recipient,
        deadline,
    };

    try {
        let hash: `0x${string}`;

        if (nativeValue > 0n) {
            const mintData = encodeFunctionData({
                abi,
                functionName: "mint",
                args: [params],
            });
            const refundData = encodeFunctionData({
                abi,
                functionName: "refundETH",
            });

            hash = await writePositionManager(signClient, {
                address: positionManager,
                functionName: "multicall",
                args: [[mintData, refundData]],
                value: nativeValue,
                gas: 5000000n,
            });
        } else {
            hash = await writePositionManager(signClient, {
                address: positionManager,
                functionName: "mint",
                args: [params],
                gas: 3000000n,
            });
        }

        const receipt = await publicClient.waitForTransactionReceipt({ hash });

        if (receipt.status === "reverted") {
            console.error("Mint reverted!", receipt);
            throw new Error("Transaction reverted");
        }

        const logs = parseEventLogs({
            abi,
            logs: receipt.logs,
            eventName: "IncreaseLiquidity",
        });

        if (logs && logs.length > 0) {
            const realTokenId = logs[0].args.tokenId;
            return { tokenId: realTokenId, txHash: receipt.transactionHash };
        }

        console.warn(
            "Transaction succeeded, but 'IncreaseLiquidity' log not found!",
        );
        return null;
    } catch (e) {
        console.error("add liquidity failed : ", e);
        throw e;
    }
};

type IncreaseLiquidityParams = {
    tokenId: bigint;
    amount0Desired: bigint;
    amount1Desired: bigint;
    amount0Min: bigint;
    amount1Min: bigint;
    deadline: bigint;
};

export const increaseLiquidity = async (
    tokenId: bigint,
    amount0Desired: bigint,
    amount1Desired: bigint,
    amount0Min: bigint,
    amount1Min: bigint,
    deadline: bigint,
    publicClient: AnyPublicClient,
    signClient: AnyWalletClient,
    nativeValue: bigint = 0n,
) => {
    ensureContractsReady();
    const { positionManager } = getActiveNetwork().contracts;

    const params: IncreaseLiquidityParams = {
        tokenId,
        amount0Desired,
        amount1Desired,
        amount0Min,
        amount1Min,
        deadline,
    };

    try {
        let hash: `0x${string}`;

        if (nativeValue > 0n) {
            const increaseData = encodeFunctionData({
                abi,
                functionName: "increaseLiquidity",
                args: [params],
            });
            const refundData = encodeFunctionData({
                abi,
                functionName: "refundETH",
            });

            hash = await writePositionManager(signClient, {
                address: positionManager,
                functionName: "multicall",
                args: [[increaseData, refundData]],
                value: nativeValue,
                gas: 5000000n,
            });
        } else {
            hash = await writePositionManager(signClient, {
                address: positionManager,
                functionName: "increaseLiquidity",
                args: [params],
                gas: 5000000n,
            });
        }

        const receipt = await publicClient.waitForTransactionReceipt({ hash });

        if (receipt.status === "reverted") {
            console.error("Increase Liquidity reverted!", receipt);
            throw new Error("Transaction reverted");
        }

        return receipt.transactionHash;
    } catch (e) {
        console.error("increase liquidity failed : ", e);
        throw e;
    }
};

type CollectParams = {
    tokenId: bigint;
    recipient: Address;
    amount0Max: bigint;
    amount1Max: bigint;
};

export const collectLiquidityRewards = async (
    tokenId: bigint,
    recipient: Address,
    amount0Max: bigint,
    amount1Max: bigint,
    publicClient: AnyPublicClient,
    signClient: AnyWalletClient,
): Promise<`0x${string}`> => {
    ensureContractsReady();
    const { positionManager } = getActiveNetwork().contracts;

    const params: CollectParams = {
        tokenId,
        recipient,
        amount0Max,
        amount1Max,
    };

    try {
        const hash = await writePositionManager(signClient, {
            address: positionManager,
            functionName: "collect",
            args: [params],
        });

        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status === "reverted") {
            console.error("Collect reverted!", receipt);
            throw new Error("Transaction reverted");
        }
        return receipt.transactionHash;
    } catch (e) {
        console.error("collect rewards failed : ", e);
        throw e;
    }
};

export const getPositionLiquidity = async (
    tokenId: bigint,
    publicClient: AnyPublicClient,
): Promise<bigint> => {
    const { positionManager } = getActiveNetwork().contracts;
    try {
        const pos = await publicClient.readContract({
            abi,
            address: positionManager,
            functionName: "positions",
            args: [tokenId],
        });
        return pos[7];
    } catch (e) {
        console.error("Failed to fetch position data: ", e);
        return 0n;
    }
};

type DecreaseLiquidityParams = {
    tokenId: bigint;
    liquidity: bigint;
    amount0Min: bigint;
    amount1Min: bigint;
    deadline: bigint;
};

export const decreaseLiquidity = async (
    tokenId: bigint,
    liquidity: bigint,
    amount0Min: bigint,
    amount1Min: bigint,
    deadline: bigint,
    recipient: Address,
    publicClient: AnyPublicClient,
    signClient: AnyWalletClient,
) => {
    ensureContractsReady();
    const { positionManager } = getActiveNetwork().contracts;

    const currentLiquidity = await getPositionLiquidity(tokenId, publicClient);
    const DecreaseParams: DecreaseLiquidityParams = {
        tokenId,
        liquidity,
        amount0Min,
        amount1Min,
        deadline,
    };

    const CollectParamsObj: CollectParams = {
        tokenId,
        recipient,
        amount0Max: maxUint128,
        amount1Max: maxUint128,
    };

    try {
        const decreaseData = encodeFunctionData({
            abi,
            functionName: "decreaseLiquidity",
            args: [DecreaseParams],
        });
        const collectData = encodeFunctionData({
            abi,
            functionName: "collect",
            args: [CollectParamsObj],
        });

        const calls =
            currentLiquidity === liquidity
                ? [
                      decreaseData,
                      collectData,
                      encodeFunctionData({
                          abi,
                          functionName: "burn",
                          args: [tokenId],
                      }),
                  ]
                : [decreaseData, collectData];

        const hash = await writePositionManager(signClient, {
            address: positionManager,
            functionName: "multicall",
            args: [calls],
        });

        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status === "reverted") {
            console.error("Decrease Liquidity reverted!", receipt);
            throw new Error("Transaction reverted");
        }
        return receipt.transactionHash;
    } catch (e) {
        console.error("remove liquidity failed : ", e);
        throw e;
    }
};
