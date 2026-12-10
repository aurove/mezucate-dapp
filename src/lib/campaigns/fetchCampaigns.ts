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
import {
  ensureContractEventsIndexed,
  ensureYieldAllocatedIndexed,
  fetchIndexedEventRows,
} from "@/lib/index/client";
import { fetchCampaignMeta } from "@/lib/storage/client";
import { getLogsChunked } from "./getLogsChunked";
import {
  readCampaignLocalMeta,
  type CampaignLocalMeta,
  writeCampaignLocalMeta,
} from "./meta";
import type {
  AllocationEvent,
  CampaignDetail,
  CampaignSummary,
  SponsoredCampaign,
  SponsorPosition,
} from "./types";

type IndexedCreatedRow = {
  campaign: Address;
  id20: Address;
  gauge: Address;
  creator: Address;
  maxRecipients: number;
  blockNumber: number;
  txHash: `0x${string}`;
};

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

async function resolveCampaignMeta(
  chainId: number,
  address: Address,
  fallbackMarketKey: string | null,
): Promise<CampaignLocalMeta | null> {
  const local = readCampaignLocalMeta(address);
  try {
    const { configured, campaign } = await fetchCampaignMeta(address, chainId);
    if (!configured || !campaign) return local;
    const name = campaign.name?.trim() ?? "";
    if (!name) return local;
    const meta: CampaignLocalMeta = {
      name,
      description: campaign.description?.trim() ?? "",
      market: campaign.marketKey ?? fallbackMarketKey ?? local?.market ?? "",
      createdAt: local?.createdAt ?? Date.now(),
      txHash: campaign.createdTxHash ?? local?.txHash ?? null,
    };
    writeCampaignLocalMeta(address, meta);
    return meta;
  } catch {
    return local;
  }
}

async function enrichSummaries(
  publicClient: PublicClient,
  chainId: number,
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

  const [results, metas] = await Promise.all([
    publicClient.multicall({
      contracts,
      allowFailure: true,
    }),
    Promise.all(
      rows.map(async (row) => {
        const market = marketForId20(row.id20);
        return resolveCampaignMeta(chainId, row.address, market.key);
      }),
    ),
  ]);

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
    const meta = metas[i];

    return {
      ...row,
      totalPrincipal,
      allocatedYield,
      unallocatedYield,
      marketLabel: market.label,
      marketKey: meta?.market || market.key,
      meta,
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

async function fetchCreatedRowsFromIndex(
  publicClient: PublicClient,
  chainId: number,
  creator?: Address,
): Promise<
  | {
      address: Address;
      creator: Address;
      id20: Address;
      gauge: Address;
      maxRecipients: number;
      blockNumber: bigint;
      transactionHash: `0x${string}` | null;
    }[]
  | null
> {
  if (typeof window === "undefined") return null;
  try {
    const indexed = await ensureContractEventsIndexed({
      publicClient,
      chainId,
      eventKeys: ["campaign_created"],
    });
    if (!indexed) return null;
    const { configured, rows } = await fetchIndexedEventRows<IndexedCreatedRow>(
      "campaign_created",
      {
        chainId,
        creator: creator ? getAddress(creator) : undefined,
        limit: 1000,
      },
    );
    if (!configured) return null;
    return rows.map((row) => ({
      address: getAddress(row.campaign),
      creator: getAddress(row.creator),
      id20: getAddress(row.id20),
      gauge: getAddress(row.gauge),
      maxRecipients: row.maxRecipients,
      blockNumber: BigInt(row.blockNumber),
      transactionHash: row.txHash,
    }));
  } catch {
    return null;
  }
}

export async function fetchCampaignSummaries(
  publicClient: PublicClient,
  chainId: number,
  opts?: { creator?: Address },
): Promise<CampaignSummary[]> {
  const fromIndex = await fetchCreatedRowsFromIndex(
    publicClient,
    chainId,
    opts?.creator,
  );
  // null = index unavailable → RPC fallback. [] is a successful empty index.
  if (fromIndex != null) {
    return enrichSummaries(publicClient, chainId, fromIndex);
  }

  const factory = getContractAddress(chainId, "CampaignFactory");
  const fromBlock = getContractDeploymentBlock(chainId, "CampaignFactory");
  if (!factory || fromBlock == null) return [];

  const logs = await getLogsChunked(publicClient, {
    address: factory,
    event: createdEvent,
    fromBlock: BigInt(fromBlock),
    toBlock: "latest",
  });

  return enrichSummaries(
    publicClient,
    chainId,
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

async function fetchMintedTokenIdsFromIndex(
  publicClient: PublicClient,
  chainId: number,
  campaign: Address,
  sponsor: Address,
): Promise<bigint[] | null> {
  if (typeof window === "undefined") return null;
  try {
    const indexed = await ensureContractEventsIndexed({
      publicClient,
      chainId,
      eventKeys: ["position_minted"],
    });
    if (!indexed) return null;
    const { configured, rows } = await fetchIndexedEventRows<{
      tokenId: string;
    }>("position_minted", {
      chainId,
      vault: getAddress(campaign),
      to: getAddress(sponsor),
      limit: 1000,
    });
    if (!configured) return null;
    return [
      ...new Set(rows.map((r) => BigInt(r.tokenId))),
    ];
  } catch {
    return null;
  }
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

  let tokenIds: bigint[] = [];
  const fromIndex = await fetchMintedTokenIdsFromIndex(
    publicClient,
    chainId,
    campaign,
    sponsor,
  );
  if (fromIndex != null) {
    tokenIds = fromIndex;
  } else {
    const logs = await getLogsChunked(publicClient, {
      address: registry,
      event: mintedEvent,
      args: { vault: campaign, to: sponsor },
      fromBlock: BigInt(fromBlock),
      toBlock: "latest",
    });

    tokenIds = [
      ...new Set(
        logs
          .map((log) => {
            const args = (log as { args?: { tokenId?: bigint } }).args;
            return args?.tokenId;
          })
          .filter((id): id is bigint => id != null),
      ),
    ];
  }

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
  const logs = await getLogsChunked(publicClient, {
    address: campaign,
    event: allocatedEvent,
    fromBlock,
    toBlock: "latest",
  });

  const events: AllocationEvent[] = [];
  for (const log of logs) {
    const args = (log as { args?: { recipient?: Address; amount?: bigint } })
      .args;
    if (!args?.recipient || args.amount == null) continue;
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
    meta: await resolveCampaignMeta(chainId, address, market.key),
    id20Symbol: String(symbolResult),
    id20Decimals: Number(decimalsResult),
    viewerShareOf,
    viewerId20Balance,
    viewerId20Allowance,
    viewerPositions,
    recentAllocations,
  };
}

async function resolveShareCandidatesFromIndex(
  publicClient: PublicClient,
  chainId: number,
  recipient: Address,
): Promise<CampaignSummary[] | null> {
  if (typeof window === "undefined") return null;
  try {
    await ensureContractEventsIndexed({
      publicClient,
      chainId,
      eventKeys: ["campaign_created"],
    });
    await ensureYieldAllocatedIndexed({ publicClient, chainId });
    const { configured, rows } = await fetchIndexedEventRows<{
      campaign: Address;
    }>("yield_allocated", {
      chainId,
      recipient: getAddress(recipient),
      limit: 1000,
    });
    if (!configured) return null;

    const unique = [
      ...new Set(rows.map((r) => getAddress(r.campaign).toLowerCase())),
    ];
    if (unique.length === 0) return [];

    const created = await fetchCreatedRowsFromIndex(publicClient, chainId);
    if (!created) return null;
    const byAddr = new Map(
      created.map((c) => [c.address.toLowerCase(), c] as const),
    );
    const partial = unique
      .map((addr) => byAddr.get(addr))
      .filter((c): c is NonNullable<typeof c> => c != null);
    return enrichSummaries(publicClient, chainId, partial);
  } catch {
    return null;
  }
}

/** Campaigns where `recipient` has a positive shareOf (via YieldAllocated discovery). */
export async function fetchCampaignsWithShareFor(
  publicClient: PublicClient,
  chainId: number,
  recipient: Address,
): Promise<Array<CampaignSummary & { shareOf: bigint }>> {
  const fromIndex = await resolveShareCandidatesFromIndex(
    publicClient,
    chainId,
    recipient,
  );
  const candidates =
    fromIndex ?? (await fetchCampaignSummaries(publicClient, chainId));
  if (candidates.length === 0) return [];

  const shares = await publicClient.multicall({
    contracts: candidates.map((c) => ({
      address: c.address,
      abi: campaignAbi,
      functionName: "shareOf" as const,
      args: [recipient] as const,
    })),
    allowFailure: true,
  });

  return candidates
    .map((c, i) => {
      const share =
        shares[i]?.status === "success"
          ? (shares[i].result as bigint)
          : BigInt(0);
      return { ...c, shareOf: share };
    })
    .filter((c) => c.shareOf > BigInt(0));
}

type IndexedMintRow = {
  tokenId: string;
  vault: string;
  to: string;
};

async function fetchMintedTokenIdsToSponsor(
  publicClient: PublicClient,
  chainId: number,
  sponsor: Address,
): Promise<bigint[] | null> {
  if (typeof window === "undefined") return null;
  try {
    const indexed = await ensureContractEventsIndexed({
      publicClient,
      chainId,
      eventKeys: ["position_minted"],
    });
    if (!indexed) return null;
    const { configured, rows } = await fetchIndexedEventRows<IndexedMintRow>(
      "position_minted",
      {
        chainId,
        to: getAddress(sponsor),
        limit: 1000,
      },
    );
    if (!configured) return null;
    return [...new Set(rows.map((r) => BigInt(r.tokenId)))];
  } catch {
    return null;
  }
}

/**
 * Campaigns where `sponsor` currently owns live mPOS principal NFTs.
 * Discovers candidate token ids from PositionMinted (index or logs), then
 * verifies ownerOf + amountOf on-chain and aggregates by vault.
 */
export async function fetchCampaignsSponsoredBy(
  publicClient: PublicClient,
  chainId: number,
  sponsor: Address,
): Promise<SponsoredCampaign[]> {
  const registry = getContractAddress(chainId, "PositionRegistry");
  const fromBlock = getContractDeploymentBlock(chainId, "PositionRegistry");
  if (!registry || fromBlock == null) return [];

  let tokenIds: bigint[] = [];
  const fromIndex = await fetchMintedTokenIdsToSponsor(
    publicClient,
    chainId,
    sponsor,
  );
  if (fromIndex != null) {
    tokenIds = fromIndex;
  } else {
    const logs = await getLogsChunked(publicClient, {
      address: registry,
      event: mintedEvent,
      args: { to: sponsor },
      fromBlock: BigInt(fromBlock),
      toBlock: "latest",
    });
    tokenIds = [
      ...new Set(
        logs
          .map((log) => {
            const args = (log as { args?: { tokenId?: bigint } }).args;
            return args?.tokenId;
          })
          .filter((id): id is bigint => id != null),
      ),
    ];
  }

  if (tokenIds.length === 0) return [];

  const reads = await publicClient.multicall({
    contracts: tokenIds.flatMap((tokenId) => [
      {
        address: registry,
        abi: positionRegistryAbi,
        functionName: "ownerOf" as const,
        args: [tokenId] as const,
      },
      {
        address: registry,
        abi: positionRegistryAbi,
        functionName: "amountOf" as const,
        args: [tokenId] as const,
      },
      {
        address: registry,
        abi: positionRegistryAbi,
        functionName: "vaultOf" as const,
        args: [tokenId] as const,
      },
    ]),
    allowFailure: true,
  });

  const sponsorLc = sponsor.toLowerCase();
  const byVault = new Map<
    string,
    { vault: Address; positions: SponsorPosition[] }
  >();

  for (let i = 0; i < tokenIds.length; i++) {
    const ownerRes = reads[i * 3];
    const amountRes = reads[i * 3 + 1];
    const vaultRes = reads[i * 3 + 2];
    if (
      ownerRes?.status !== "success" ||
      amountRes?.status !== "success" ||
      vaultRes?.status !== "success"
    ) {
      continue;
    }
    const owner = getAddress(ownerRes.result as Address);
    if (owner.toLowerCase() !== sponsorLc) continue;
    const amount = amountRes.result as bigint;
    if (amount === BigInt(0)) continue;
    const vault = getAddress(vaultRes.result as Address);
    const key = vault.toLowerCase();
    const entry = byVault.get(key) ?? { vault, positions: [] };
    entry.positions.push({ tokenId: tokenIds[i], amount });
    byVault.set(key, entry);
  }

  if (byVault.size === 0) return [];

  const vaults = [...byVault.values()];
  const metaReads = await publicClient.multicall({
    contracts: vaults.flatMap(({ vault }) => [
      {
        address: vault,
        abi: campaignAbi,
        functionName: "creator" as const,
      },
      {
        address: vault,
        abi: campaignAbi,
        functionName: "id20" as const,
      },
      {
        address: vault,
        abi: campaignAbi,
        functionName: "gauge" as const,
      },
      {
        address: vault,
        abi: campaignAbi,
        functionName: "maxRecipients" as const,
      },
    ]),
    allowFailure: true,
  });

  const baseRows: Omit<
    CampaignSummary,
    | "totalPrincipal"
    | "allocatedYield"
    | "unallocatedYield"
    | "marketLabel"
    | "marketKey"
    | "meta"
  >[] = [];

  for (let i = 0; i < vaults.length; i++) {
    const creatorRes = metaReads[i * 4];
    const id20Res = metaReads[i * 4 + 1];
    const gaugeRes = metaReads[i * 4 + 2];
    const maxRes = metaReads[i * 4 + 3];
    if (
      creatorRes?.status !== "success" ||
      id20Res?.status !== "success" ||
      gaugeRes?.status !== "success" ||
      maxRes?.status !== "success"
    ) {
      continue;
    }
    baseRows.push({
      address: vaults[i].vault,
      creator: getAddress(creatorRes.result as Address),
      id20: getAddress(id20Res.result as Address),
      gauge: getAddress(gaugeRes.result as Address),
      maxRecipients: Number(maxRes.result),
      blockNumber: BigInt(0),
      transactionHash: null,
    });
  }

  const summaries = await enrichSummaries(publicClient, chainId, baseRows);
  const summaryByVault = new Map(
    summaries.map((s) => [s.address.toLowerCase(), s]),
  );

  const sponsored: SponsoredCampaign[] = [];
  for (const { vault, positions } of vaults) {
    const summary = summaryByVault.get(vault.toLowerCase());
    if (!summary) continue;
    const sponsoredPrincipal = positions.reduce(
      (sum, p) => sum + p.amount,
      BigInt(0),
    );
    sponsored.push({
      ...summary,
      positionCount: positions.length,
      sponsoredPrincipal,
      positions: positions.sort((a, b) => (a.tokenId > b.tokenId ? -1 : 1)),
    });
  }

  return sponsored.sort((a, b) =>
    a.sponsoredPrincipal === b.sponsoredPrincipal
      ? 0
      : a.sponsoredPrincipal > b.sponsoredPrincipal
        ? -1
        : 1,
  );
}
