import { zeroAddress, type Address } from "viem";
import type { AnyPublicClient } from "./clients";
import { sortAddresses } from "./math/sortAddress";
import { getActiveNetwork } from "../config/networks";
import { isPlaceholderAddress } from "../config/qmsContracts";

const factoryAbi = [
    {
        type: "function",
        name: "getPool",
        inputs: [
            { name: "", type: "address", internalType: "address" },
            { name: "", type: "address", internalType: "address" },
            { name: "", type: "uint24", internalType: "uint24" },
        ],
        outputs: [{ name: "", type: "address", internalType: "address" }],
        stateMutability: "view",
    },
] as const;

export const getPoolWithDirectCall = async (
    tokenA: Address,
    tokenB: Address,
    fee: number,
    publicClient: AnyPublicClient,
): Promise<Address> => {
    const factory = getActiveNetwork().contracts.factory;
    if (
        isPlaceholderAddress(factory) ||
        isPlaceholderAddress(tokenA) ||
        isPlaceholderAddress(tokenB)
    ) {
        return zeroAddress;
    }
    const [token0, token1] = sortAddresses(tokenA, tokenB);
    return (await publicClient.readContract({
        abi: factoryAbi,
        address: factory,
        functionName: "getPool",
        args: [token0, token1, fee],
    })) as Address;
};
