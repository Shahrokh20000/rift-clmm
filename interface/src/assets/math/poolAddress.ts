import {
    type Address,
    encodeAbiParameters,
    encodePacked,
    keccak256,
    getAddress,
    zeroAddress,
} from "viem";
import { sortAddresses } from "./sortAddress";
import type { AnyPublicClient } from "../clients";
import { getActiveChainKey, getActiveNetwork } from "../../config/networks";
import { isPlaceholderAddress } from "../../config/qmsContracts";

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

export const computePoolAddress = (
    tokenA: Address,
    tokenB: Address,
    fee: number,
): Address => {
    const chainKey = getActiveChainKey();
    const { factory, poolInitCodeHash } = getActiveNetwork().contracts;
    const [token0, token1] = sortAddresses(tokenA, tokenB);

    // Official Uniswap v3 uses abi.encode(token0, token1, fee) for CREATE2 salt
    // Seismic custom pool deployer used abi.encodePacked
    const salt =
        chainKey === "qms"
            ? keccak256(
                  encodeAbiParameters(
                      [
                          { type: "address" },
                          { type: "address" },
                          { type: "uint24" },
                      ],
                      [token0, token1, fee],
                  ),
              )
            : keccak256(
                  encodePacked(
                      ["address", "address", "uint24"],
                      [token0, token1, fee],
                  ),
              );

    const hash = keccak256(
        encodePacked(
            ["bytes1", "address", "bytes32", "bytes32"],
            ["0xff", factory, salt, poolInitCodeHash],
        ),
    );

    return getAddress(`0x${hash.slice(-40)}`);
};

export const poolAvailableInFactory = async (
    tokenA: Address,
    tokenB: Address,
    fee: number,
    publicClient: AnyPublicClient,
): Promise<boolean> => {
    const factory = getActiveNetwork().contracts.factory;
    if (
        isPlaceholderAddress(factory) ||
        isPlaceholderAddress(tokenA) ||
        isPlaceholderAddress(tokenB)
    ) {
        return false;
    }

    const [token0, token1] = sortAddresses(tokenA, tokenB);

    const returnedAddressFromFactory = (await publicClient.readContract({
        abi: factoryAbi,
        address: factory,
        functionName: "getPool",
        args: [token0, token1, fee],
    })) as Address;

    return returnedAddressFromFactory !== zeroAddress;
};
