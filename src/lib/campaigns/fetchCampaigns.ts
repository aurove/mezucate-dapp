import {
  type Address,
  type PublicClient,
  getAddress,
  parseAbiItem,
} from "viem";
import {
  getContractAddress,
  getContractDeploymentBlock,
} from "@/contracts";
import { getId20Markets } from "@/lib/markets/id20";
import {
  campaignAbi,
  campaignCreatedEvent,
  erc20Abi,
  positionMintedEvent,
  positionRegistryAbi,
  yieldAllocatedEvent,
} from "./abi";
import { readCampaignLocalMeta } from "./meta";
import type {
  AllocationEvent,
  CampaignDetail,
  CampaignSummary,
  SponsorPosition,
} from "./types";

const createdEvent = parseAbiItem(campaignCreatedEvent);
const mintedEvent = parseAbiItem(positionMintedEvent);
const allocatedEvent = parseAbiItem(yieldAllocatedEvent);

function marketForId20(id20: Address) {
  const markets = getId20Markets();
  const match = markets.find(
    (m) => m.id20.toLowerCase() === id20.toLowerCase(),
  );
  return match
    ? { key: match.key, label: match.label }
    : { key: null as string | null, label: "Id20 market" };
}

async function enrichSummaries(
  publicClient: PublicClient,
  rows: Omit<
    CampaignSummary,
    | "totalPrincipal"
    | "allocatedYield"
    | "unallocatedYield"
    | "marketLabel"
    | "marketKey"
    | "meta"
  >[],
): Promise<CampaignSummary[]> {
  if (rows.length === 0) return [];

  const contracts = rows.flatMap((row) => [
    {
      address: row.address,
      abi: campaignAbi,
      functionName: "totalPrincipal" as const,
    },
    {
      address: row.address,
      abi: campaignAbi,
      functionName: "allocatedYield" as const,
    },
    {
      address: row.address,
      abi: campaignAbi,
      functionName: "unallocatedYield" as const,
    },
  ]);

  const results = await publicClient.multicall({
    contracts,
    allowFailure: true,
  });

  return rows.map((row, i) => {
    const base = i * 3;
    const totalPrincipal =
      results[base]?.status === "success"
        ? (results[base].result as bigint)
        : BigInt(0);
    const allocatedYield =
      results[base + 1]?.status === "success"
        ? (results[base + 1].result as bigint)
        : BigInt(0);
    const unallocatedYield =
      results[base + 2]?.status === "success"
        ? (results[base + 2].result as bigint)
        : BigInt(0);
    const market = marketForId20(row.id20);

    return {
      ...row,
      totalPrincipal,
      allocatedYield,
      unallocatedYield,
      marketLabel: market.label,
      marketKey: market.key,
      meta: readCampaignLocalMeta(row.address),
    } satisfies CampaignSummary;
  });
}

type CreatedLog = {
  args?: {
    campaign?: Address;
    id20?: Address;
    gauge?: Address;
    maxRecipients?: bigint;
    creator?: Address;
  };
  blockNumber?: bigint | null;
  transactionHash?: `0x${string}` | null;
};

function parseCreatedLogs(logs: readonly CreatedLog[], creatorFilter?: Address) {
  const creatorLc = creatorFilter?.toLowerCase();
  return logs
    .map((log) => {
      const args = log.args ?? {};
      if (
        !args.campaign ||
        !args.id20 ||
        !args.gauge ||
        args.maxRecipients == null ||
        !args.creator
      ) {
        return null;
      }
      if (creatorLc && args.creator.toLowerCase() !== creatorLc) return null;
      return {
        address: getAddress(args.campaign),
        creator: getAddress(args.creator),
        id20: getAddress(args.id20),
        gauge: getAddress(args.gauge),
        maxRecipients: Number(args.maxRecipients),
        blockNumber: log.blockNumber ?? BigInt(0),
        transactionHash: log.transactionHash ?? null,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row != null)
    .sort((a, b) =>
      a.blockNumber === b.blockNumber
        ? 0
        : a.blockNumber > b.blockNumber
          ? -1
          : 1,
    );
}

export async function fetchCampaignSummaries(
  publicClient: PublicClient,
  chainId: number,
  opts?: { creator?: Address },
): Promise<CampaignSummary[]> {
  const factory = getContractAddress(chainId, "CampaignFactory");
  const fromBlock = getContractDeploymentBlock(chainId, "CampaignFactory");
  if (!factory || fromBlock == null) return [];

  const logs = await publicClient.getLogs({
    address: factory,
    event: createdEvent,
    fromBlock: BigInt(fromBlock),
    toBlock: "latest",
  });

  return enrichSummaries(
    publicClient,
    parseCreatedLogs(logs as CreatedLog[], opts?.creator),
  );
}

export async function fetchCampaignsCreatedBy(
  publicClient: PublicClient,
  chainId: number,
  creator: Address,
): Promise<CampaignSummary[]> {
  return fetchCampaignSummaries(publicClient, chainId, { creator });
}

export async function fetchSponsorPositions(
  publicClient: PublicClient,
  chainId: number,
  campaign: Address,
  sponsor: Address,
): Promise<SponsorPosition[]> {
  const registry = getContractAddress(chainId, "PositionRegistry");
  const fromBlock = getContractDeploymentBlock(chainId, "PositionRegistry");
  if (!registry || fromBlock == null) return [];

  const logs = await publicClient.getLogs({
    address: registry,
    event: mintedEvent,
    args: { vault: campaign, to: sponsor },
    fromBlock: BigInt(fromBlock),
    toBlock: "latest",
  });

  const tokenIds = [
    ...new Set(
      logs
        .map((log) => (log.args as { tokenId?: bigint }).tokenId)
        .filter((id): id is bigint => id != null),
    ),
  ];

  if (tokenIds.length === 0) return [];

  const amounts = await publicClient.multicall({
    contracts: tokenIds.map((tokenId) => ({
      address: registry,
      abi: positionRegistryAbi,
      functionName: "amountOf" as const,
      args: [tokenId] as const,
    })),
    allowFailure: true,
  });

  const positions: SponsorPosition[] = [];
  for (let i = 0; i < tokenIds.length; i++) {
    if (amounts[i]?.status !== "success") continue;
    const amount = amounts[i].result as bigint;
    if (amount === BigInt(0)) continue;
    positions.push({ tokenId: tokenIds[i], amount });
  }
  return positions.sort((a, b) => (a.tokenId > b.tokenId ? -1 : 1));
}

export async function fetchRecentAllocations(
  publicClient: PublicClient,
  campaign: Address,
  fromBlock: bigint,
  limit = 12,
): Promise<AllocationEvent[]> {
  const logs = await publicClient.getLogs({
    address: campaign,
    event: allocatedEvent,
    fromBlock,
    toBlock: "latest",
  });

  const events: AllocationEvent[] = [];
  for (const log of logs) {
    const args = log.args as { recipient?: Address; amount?: bigint };
    if (!args.recipient || args.amount == null) continue;
    events.push({
      recipient: getAddress(args.recipient),
      amount: args.amount,
      blockNumber: log.blockNumber ?? BigInt(0),
      transactionHash: log.transactionHash,
    });
  }
  return events.reverse().slice(0, limit);
}

export async function fetchCampaignDetail(
  publicClient: PublicClient,
  chainId: number,
  campaign: Address,
  viewer?: Address | null,
): Promise<CampaignDetail> {
  const address = getAddress(campaign);
  const factoryFrom = getContractDeploymentBlock(chainId, "CampaignFactory");

  const [
    creator,
    id20,
    gauge,
    registry,
    maxRecipients,
    totalPrincipal,
    allocatedYield,
    unallocatedYield,
    accruedYield,
  ] = await Promise.all([
    publicClient.readContract({
      address,
      abi: campaignAbi,
      functionName: "creator",
    }),
    publicClient.readContract({
      address,
      abi: campaignAbi,
      functionName: "id20",
    }),
    publicClient.readContract({
      address,
      abi: campaignAbi,
      functionName: "gauge",
    }),
    publicClient.readContract({
      address,
      abi: campaignAbi,
      functionName: "registry",
    }),
    publicClient.readContract({
      address,
      abi: campaignAbi,
      functionName: "maxRecipients",
    }),
    publicClient.readContract({
      address,
      abi: campaignAbi,
      functionName: "totalPrincipal",
    }),
    publicClient.readContract({
      address,
      abi: campaignAbi,
      functionName: "allocatedYield",
    }),
    publicClient.readContract({
      address,
      abi: campaignAbi,
      functionName: "unallocatedYield",
    }),
    publicClient.readContract({
      address,
      abi: campaignAbi,
      functionName: "accruedYield",
    }),
  ]);

  const id20Addr = getAddress(id20 as Address);
  const [symbolResult, decimalsResult] = await Promise.all([
    publicClient
      .readContract({
        address: id20Addr,
        abi: erc20Abi,
        functionName: "symbol",
      })
      .catch(() => "Id20"),
    publicClient
      .readContract({
        address: id20Addr,
        abi: erc20Abi,
        functionName: "decimals",
      })
      .catch(() => 18),
  ]);

  let viewerShareOf = BigInt(0);
  let viewerId20Balance = BigInt(0);
  let viewerId20Allowance = BigInt(0);
  let viewerPositions: SponsorPosition[] = [];

  if (viewer) {
    const [share, balance, allowance, positions] = await Promise.all([
      publicClient.readContract({
        address,
        abi: campaignAbi,
        functionName: "shareOf",
        args: [viewer],
      }),
      publicClient.readContract({
        address: id20Addr,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [viewer],
      }),
      publicClient.readContract({
        address: id20Addr,
        abi: erc20Abi,
        functionName: "allowance",
        args: [viewer, address],
      }),
      fetchSponsorPositions(publicClient, chainId, address, viewer),
    ]);
    viewerShareOf = share as bigint;
    viewerId20Balance = balance as bigint;
    viewerId20Allowance = allowance as bigint;
    viewerPositions = positions;
  }

  const recentAllocations = await fetchRecentAllocations(
    publicClient,
    address,
    BigInt(factoryFrom ?? 0),
  );

  const market = marketForId20(id20Addr);

  return {
    address,
    creator: getAddress(creator as Address),
    id20: id20Addr,
    gauge: getAddress(gauge as Address),
    registry: getAddress(registry as Address),
    maxRecipients: Number(maxRecipients),
    blockNumber: BigInt(0),
    transactionHash: null,
    totalPrincipal: totalPrincipal as bigint,
    allocatedYield: allocatedYield as bigint,
    unallocatedYield: unallocatedYield as bigint,
    accruedYield: accruedYield as bigint,
    marketLabel: market.label,
    marketKey: market.key,
    meta: readCampaignLocalMeta(address),
    id20Symbol: String(symbolResult),
    id20Decimals: Number(decimalsResult),
    viewerShareOf,
    viewerId20Balance,
    viewerId20Allowance,
    viewerPositions,
    recentAllocations,
  };
}

/** Campaigns where `recipient` has a positive shareOf (via YieldAllocated discovery). */
export async function fetchCampaignsWithShareFor(
  publicClient: PublicClient,
  chainId: number,
  recipient: Address,
): Promise<Array<CampaignSummary & { shareOf: bigint }>> {
  const summaries = await fetchCampaignSummaries(publicClient, chainId);
  if (summaries.length === 0) return [];

  const shares = await publicClient.multicall({
    contracts: summaries.map((c) => ({
      address: c.address,
      abi: campaignAbi,
      functionName: "shareOf" as const,
      args: [recipient] as const,
    })),
    allowFailure: true,
  });

  return summaries
    .map((c, i) => {
      const share =
        shares[i]?.status === "success"
          ? (shares[i].result as bigint)
          : BigInt(0);
      return { ...c, shareOf: share };
    })
    .filter((c) => c.shareOf > BigInt(0));
}
