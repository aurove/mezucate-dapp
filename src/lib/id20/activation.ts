import {
  getAddress,
  type Address,
  type PublicClient,
  type WalletClient,
} from "viem";
import { getId20Markets, type Id20Market } from "@/lib/markets/id20";
import { getAppChain } from "@/lib/web3/chains";

const ACTIVATION_CACHE_PREFIX = "mz:id20-activated:";

export const id20GaugeActivationAbi = [
  {
    type: "function",
    name: "activate",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
  {
    type: "function",
    name: "accountState",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "isActivated", type: "bool" },
          { name: "settledUnits", type: "uint256" },
          { name: "rewardWeight", type: "uint256" },
          { name: "debtWeight", type: "uint256" },
          { name: "unsettledCredit", type: "uint256" },
          { name: "lentWeight", type: "uint256" },
          { name: "claimableReward", type: "uint256" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "accountMetadata",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "isActive", type: "bool" },
          { name: "weight", type: "uint256" },
          { name: "debt", type: "uint256" },
          { name: "credit", type: "uint256" },
          { name: "lent", type: "uint256" },
          { name: "accruedReward", type: "uint256" },
          { name: "earned", type: "uint256" },
        ],
      },
    ],
  },
] as const;

export type Id20ActivationTarget = {
  key: string;
  symbol: string;
  id20: Address;
  gauge: Address;
};

function activationCacheKey(
  chainId: number,
  gauge: Address,
  account: Address,
) {
  return `${ACTIVATION_CACHE_PREFIX}${chainId}:${gauge.toLowerCase()}:${account.toLowerCase()}`;
}

export function readId20ActivationCache(
  chainId: number,
  gauge: Address,
  account: Address,
): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(activationCacheKey(chainId, gauge, account)) ===
      "1"
    );
  } catch {
    return false;
  }
}

export function writeId20ActivationCache(
  chainId: number,
  gauge: Address,
  account: Address,
) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      activationCacheKey(chainId, gauge, account),
      "1",
    );
  } catch {
    // Private mode or quota errors should not block the on-chain check.
  }
}

export function defaultId20ActivationTargets(): Id20ActivationTarget[] {
  return getId20Markets().map((market) => marketToActivationTarget(market));
}

export function marketToActivationTarget(
  market: Id20Market,
): Id20ActivationTarget {
  return {
    key: market.key,
    symbol: market.key,
    id20: getAddress(market.id20),
    gauge: getAddress(market.gauge),
  };
}

export function activationTargetForId20(
  id20: Address,
): Id20ActivationTarget | null {
  const needle = id20.toLowerCase();
  const market = getId20Markets().find(
    (item) => item.id20.toLowerCase() === needle,
  );
  return market ? marketToActivationTarget(market) : null;
}

export function activationTargetForGauge(
  gauge: Address,
): Id20ActivationTarget | null {
  const needle = gauge.toLowerCase();
  const market = getId20Markets().find(
    (item) => item.gauge.toLowerCase() === needle,
  );
  return market ? marketToActivationTarget(market) : null;
}

function readActivatedFlag(value: unknown): boolean | null {
  if (Array.isArray(value) && typeof value[0] === "boolean") return value[0];
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.isActivated === "boolean") return record.isActivated;
  if (typeof record.isActive === "boolean") return record.isActive;
  return null;
}

export async function readId20Activated(input: {
  publicClient: PublicClient;
  gauge: Address;
  account: Address;
}): Promise<boolean> {
  try {
    const state = await input.publicClient.readContract({
      address: input.gauge,
      abi: id20GaugeActivationAbi,
      functionName: "accountState",
      args: [input.account],
    });
    const activated = readActivatedFlag(state);
    if (activated != null) return activated;
  } catch {
    // Mezo testnet gauges still expose accountMetadata instead of accountState.
  }

  const metadata = await input.publicClient.readContract({
    address: input.gauge,
    abi: id20GaugeActivationAbi,
    functionName: "accountMetadata",
    args: [input.account],
  });
  const activated = readActivatedFlag(metadata);
  if (activated == null) {
    throw new Error("Could not read Id20 activation status.");
  }
  return activated;
}

export async function isId20ActivatedCachedOrOnChain(input: {
  publicClient: PublicClient;
  chainId: number;
  gauge: Address;
  account: Address;
}): Promise<boolean> {
  if (readId20ActivationCache(input.chainId, input.gauge, input.account)) {
    return true;
  }
  const activated = await readId20Activated(input);
  if (activated) {
    writeId20ActivationCache(input.chainId, input.gauge, input.account);
  }
  return activated;
}

async function waitForActivationTx(
  publicClient: PublicClient,
  hash: `0x${string}`,
) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new Error(`Id20 activation failed: ${hash}`);
  }
  return receipt;
}

export async function ensureId20Activated(input: {
  publicClient: PublicClient;
  walletClient: WalletClient;
  chainId: number;
  account: Address;
  targets?: Id20ActivationTarget[];
}) {
  const account = getAddress(input.account);
  const targets = input.targets ?? defaultId20ActivationTargets();

  for (const target of targets) {
    const already = await isId20ActivatedCachedOrOnChain({
      publicClient: input.publicClient,
      chainId: input.chainId,
      gauge: target.gauge,
      account,
    });
    if (already) continue;

    const hash = await input.walletClient.writeContract({
      account,
      chain: input.walletClient.chain ?? getAppChain(),
      address: target.gauge,
      abi: id20GaugeActivationAbi,
      functionName: "activate",
    });
    await waitForActivationTx(input.publicClient, hash);

    const confirmed = await readId20Activated({
      publicClient: input.publicClient,
      gauge: target.gauge,
      account,
    });
    if (!confirmed) {
      throw new Error(`${target.symbol} Id20 activation could not be confirmed.`);
    }
    writeId20ActivationCache(input.chainId, target.gauge, account);
  }
}
