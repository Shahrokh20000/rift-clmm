import { erc20Abi, type Address } from "viem";
import type { AnyPublicClient, AnyWalletClient, sigClient } from "./clients";
import { showLog } from "./log";
import { signedReadContract } from "seismic-viem";
import { getActiveChainKey } from "../config/networks";
import { isPlaceholderAddress } from "../config/qmsContracts";

const src20Abi = [
    {
        name: "balanceOf",
        type: "function",
        stateMutability: "view",
        inputs: [{ name: "account", type: "address" }],
        outputs: [{ name: "", type: "uint256" }],
    },
] as const;

export const balanceOf = async (
    address: Address,
    user: Address,
    publicClient: AnyPublicClient,
    signClient?: AnyWalletClient | null,
): Promise<bigint> => {
    const chainKey = getActiveChainKey();

    if (chainKey === "qms") {
        if (isPlaceholderAddress(address)) return 0n;
        try {
            return (await publicClient.readContract({
                abi: erc20Abi,
                address,
                functionName: "balanceOf",
                args: [user],
            })) as bigint;
        } catch (err) {
            console.warn("QMS ERC20 balanceOf failed:", err);
            return 0n;
        }
    }

    try {
        return (await publicClient.readContract({
            abi: erc20Abi,
            address,
            functionName: "balanceOf",
            args: [user],
        })) as bigint;
    } catch {
        if (!signClient) return 0n;
        try {
            const bal = (await signedReadContract(signClient as sigClient, {
                abi: src20Abi,
                address,
                functionName: "balanceOf",
                args: [user],
            })) as bigint;

            return bal;
        } catch (fallbackError) {
            console.log("SRC20 balanceOf failed:", fallbackError);
            showLog("Failed to fetch Shielded Balance", "error");
            return 0n;
        }
    }
};
