import { erc20Abi, type Address } from "viem";
import type { AnyPublicClient, AnyWalletClient, sigClient } from "./clients";
import { showLog } from "./log";
import { signedReadContract } from "seismic-viem";
import { getActiveChainKey } from "../config/networks";
import { isPlaceholderAddress, qmsTestnetChain } from "../config/qmsContracts";

const src20ApproveAbi = [
    {
        name: "approve",
        type: "function",
        stateMutability: "nonpayable",
        inputs: [
            { name: "spender", type: "address" },
            { name: "amount", type: "suint256" },
        ],
        outputs: [{ name: "", type: "bool" }],
    },
] as const;

export const approve = async (
    token: Address,
    to: Address,
    amount: bigint,
    signClient: AnyWalletClient,
    publicClient: AnyPublicClient,
): Promise<boolean> => {
    const chainKey = getActiveChainKey();

    // Standard viem ERC-20 approval on QMS Network
    if (chainKey === "qms") {
        if (isPlaceholderAddress(token) || isPlaceholderAddress(to)) {
            showLog(
                "QMS contracts not configured yet. Add deployed addresses in src/config/qmsContracts.ts.",
                "error",
            );
            return false;
        }
        try {
            const wallet = signClient as unknown as {
                account?: unknown;
                writeContract: (args: Record<string, unknown>) => Promise<`0x${string}`>;
            };
            const hash = await wallet.writeContract({
                abi: erc20Abi,
                address: token,
                functionName: "approve",
                args: [to, amount],
                chain: qmsTestnetChain,
                account: wallet.account,
            });
            const receipt = await publicClient.waitForTransactionReceipt({
                hash,
            });
            if (receipt.status === "reverted") {
                throw new Error("Standard ERC20 approve reverted");
            }
            const symbol = await publicClient
                .readContract({
                    abi: erc20Abi,
                    address: token,
                    functionName: "symbol",
                })
                .catch(() => "Token");
            showLog(`Approved ${symbol} on QMS`, "success");
            return true;
        } catch (err) {
            console.error("QMS ERC20 approve failed:", err);
            return false;
        }
    }

    // Seismic Testnet: standard ERC20 -> SRC20 shielded fallback
    const seismicSigner = signClient as sigClient;
    try {
        const hash = await seismicSigner.writeContract({
            abi: erc20Abi,
            address: token,
            functionName: "approve",
            args: [to, amount],
            gas: 1000000n,
        });

        const receipt = await publicClient.waitForTransactionReceipt({ hash });

        if (receipt.status === "reverted") {
            throw new Error("Standard ERC20 approve reverted");
        }

        const symbol = await publicClient
            .readContract({
                abi: erc20Abi,
                address: token,
                functionName: "symbol",
            })
            .catch(() => "Token");

        showLog(`Approved ${symbol}`, "success");
        console.log("Approved successfully (ERC20): ", receipt);
        return true;
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        console.log(
            "Standard approve failed. Attempting SRC20 Fallback...",
            msg,
        );

        try {
            const fallbackHash = await seismicSigner.writeContract({
                abi: src20ApproveAbi,
                address: token,
                functionName: "approve",
                args: [to, amount],
                gas: 1000000n,
            });

            const fallbackReceipt =
                await publicClient.waitForTransactionReceipt({
                    hash: fallbackHash,
                });

            if (fallbackReceipt.status === "reverted") {
                console.log("SRC20 Approve transaction reverted on-chain!");
                return false;
            }

            const symbol = await publicClient
                .readContract({
                    abi: erc20Abi,
                    address: token,
                    functionName: "symbol",
                })
                .catch(() => "Shielded Token");

            showLog(`Approved ${symbol} (SRC20)`, "success");
            console.log("Approved successfully (SRC20): ", fallbackReceipt);
            return true;
        } catch (fallbackError) {
            console.log(
                "Both ERC20 and SRC20 Approve execution failed: ",
                fallbackError,
            );
            return false;
        }
    }
};

export const checkAllowance = async (
    token: `0x${string}`,
    owner: `0x${string}`,
    spender: `0x${string}`,
    pubClient: AnyPublicClient,
    sigClient?: AnyWalletClient | null,
): Promise<bigint> => {
    const chainKey = getActiveChainKey();

    if (chainKey === "qms") {
        if (isPlaceholderAddress(token) || isPlaceholderAddress(spender)) {
            return 0n;
        }
        try {
            return (await pubClient.readContract({
                address: token,
                abi: erc20Abi,
                functionName: "allowance",
                args: [owner, spender],
            })) as bigint;
        } catch (err) {
            console.warn("QMS allowance read failed:", err);
            return 0n;
        }
    }

    try {
        return (await pubClient.readContract({
            address: token,
            abi: erc20Abi,
            functionName: "allowance",
            args: [owner, spender],
        })) as bigint;
    } catch {
        if (!sigClient) return 0n;
        try {
            const result = await signedReadContract(sigClient as sigClient, {
                address: token,
                abi: erc20Abi,
                functionName: "allowance",
                args: [owner, spender],
            });
            return result as bigint;
        } catch (fallbackError) {
            console.error("Failed to read allowance:", fallbackError);
            return 0n;
        }
    }
};
