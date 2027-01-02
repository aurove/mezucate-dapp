import { BaseError, ContractFunctionRevertedError, decodeErrorResult } from "viem";
import contractsRegistry from "@/contracts/registry";

type AbiErrorFragment = {
  type: "error";
  name: string;
  inputs?: readonly { type: string; name?: string }[];
};

const FRIENDLY: Record<string, string> = {
  ZeroAddress: "A required address is missing.",
  ZeroAmount: "Enter an amount greater than zero.",
  InvalidMaxRecipients: "Max recipients must be between 1 and 64.",
  InvalidBallot: "Recipient ballot is invalid for this campaign.",
  OnlyCreator: "Only the campaign creator can do that.",
  NothingToClaim: "Nothing to claim for that recipient.",
  NoGaugeRewards: "No gauge rewards are available yet.",
  GaugeMismatch: "Gauge does not match the selected Id20.",
  InvalidGauge: "Gauge address is invalid.",
  AlreadyActive: "This wallet is already activated on Id20.",
  UserRejectedRequestError: "You rejected the request in your wallet.",
};

const KNOWN_ERROR_ABIS = (() => {
  const seen = new Set<string>();
  const abis: AbiErrorFragment[][] = [];
  for (const chainContracts of Object.values(contractsRegistry)) {
    for (const contract of Object.values(chainContracts)) {
      const errors = (contract.abi as unknown as { type?: string }[]).filter(
        (e) => e.type === "error",
      ) as AbiErrorFragment[];
      if (!errors.length) continue;
      const key = errors.map((e) => e.name).join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      abis.push(errors);
    }
  }
  return abis;
})();

function isHex(value: unknown): value is `0x${string}` {
  return typeof value === "string" && value.startsWith("0x");
}

function extractRevertData(error: unknown, depth = 0): `0x${string}` | undefined {
  if (!error || typeof error !== "object" || depth > 5) return undefined;
  const record = error as Record<string, unknown>;
  if (isHex(record.data)) return record.data;
  if (record.data && typeof record.data === "object") {
    const nested = (record.data as Record<string, unknown>).data;
    if (isHex(nested)) return nested;
  }
  return (
    extractRevertData(record.cause, depth + 1) ??
    extractRevertData(record.error, depth + 1)
  );
}

function decodeFromAbis(data: `0x${string}`): string | undefined {
  for (const abi of KNOWN_ERROR_ABIS) {
    try {
      const decoded = decodeErrorResult({ abi: abi as never, data });
      return FRIENDLY[decoded.errorName] ?? decoded.errorName;
    } catch {
      continue;
    }
  }
  return undefined;
}

export function getParsedError(error: unknown): string {
  if (!error) return "Unknown error";

  if (typeof error === "string") return FRIENDLY[error] ?? error;

  if (error instanceof BaseError) {
    const reverted = error.walk(
      (e) => e instanceof ContractFunctionRevertedError,
    );
    if (reverted instanceof ContractFunctionRevertedError) {
      const name = reverted.data?.errorName;
      if (name) return FRIENDLY[name] ?? name;
    }

    const data = extractRevertData(error);
    if (data) {
      const decoded = decodeFromAbis(data);
      if (decoded) return decoded;
    }

    if (
      error.name === "UserRejectedRequestError" ||
      error.shortMessage?.toLowerCase().includes("user rejected") ||
      error.message?.toLowerCase().includes("user rejected")
    ) {
      return FRIENDLY.UserRejectedRequestError;
    }

    return error.shortMessage || error.message || error.name;
  }

  if (typeof error === "object" && error && "message" in error) {
    const message = String((error as { message: unknown }).message);
    if (message.toLowerCase().includes("user rejected")) {
      return FRIENDLY.UserRejectedRequestError;
    }
    return message;
  }

  return "Transaction failed";
}
