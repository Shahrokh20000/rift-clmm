import { erc20Abi, type Address } from "viem";
import type { AnyPublicClient } from "./clients";
import { isPlaceholderAddress } from "../config/qmsContracts";

export const getDecimal = async (
    address: Address,
    publicClient: AnyPublicClient,
) => {
    if (isPlaceholderAddress(address)) return undefined;
    try {
        return await publicClient.readContract({
            abi: erc20Abi,
            address,
            functionName: "decimals",
        });
    } catch (e) {
        console.log("getting decimals failed address : ", address, "error : ", e);
        return undefined;
    }
};
