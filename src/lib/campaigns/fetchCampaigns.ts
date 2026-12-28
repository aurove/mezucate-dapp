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
  getLegacyCampaignFactory,
  legacyCampaignAbi,
  legacyCampaignCreatedEvent,
  positionMintedEvent,
  positionRegistryAbi,
  yieldAllocatedEvent,
} from "./abi";
import { MERKLE_MAX_SEATS } from "@/lib/merkle/config";
import {
  campaignSupportsMerkle,
  fetchCampaignClaimable,
  fetchMerkleLeavesForCampaignAccount,
  fetchUnclaimedMerkleLeaves,
} from "./merkleClaims";
import {
  ensureContractEventsIndexed,
  ensureYieldAllocatedIndexed,
  fetchIndexedEventRows,
} from "@/lib/index/client";
import {
  fetchCampaignMeta,
  fetchCampaignsList,
  scheduleCampaignFundsSnapshot,
  type CampaignMetaDto,
} from "@/lib/storage/client";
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

type CreatedBaseRow = Omit<
  CampaignSummary,
  | "totalPrincipal"
  | "allocatedYield"
  | "unallocatedYield"
  | "marketLabel"
  | "marketKey"
  | "meta"
>;

export type FetchCampaignSummariesOpts = {
  creator?: Address;
  /** When false, skip multicall funds (paint from DB first). Default true. */
  funds?: boolean;
};

function createdEventForFactory(chainId: number, factory: Address) {
  const legacy = getLegacyCampaignFactory(chainId);
  if (legacy && factory.toLowerCase() === legacy.address.toLowerCase()) {
    return parseAbiItem(legacyCampaignCreatedEvent);
  }
  return parseAbiItem(campaignCreatedEvent);
}

function campaignFactorySources(chainId: number) {
  const sources: Array<{ address: Address; fromBlock: bigint }> = [];
  const current = getContractAddress(chainId, "CampaignFactory");
  const currentFrom = getContractDeploymentBlock(chainId, "CampaignFactory");
  if (current && currentFrom != null) {
    sources.push({ address: current, fromBlock: BigInt(currentFrom) });
  }
  const legacy = getLegacyCampaignFactory(chainId);
  if (
    legacy &&
    !sources.some(
      (source) => source.address.toLowerCase() === legacy.address.toLowerCase(),
    )
  ) {
    sources.push({
      address: getAddress(legacy.address),
      fromBlock: BigInt(legacy.deploymentBlock),
    });
  }
  return sources;
}

function positionRegistrySources(chainId: number) {
  const sources: Array<{ address: Address; fromBlock: bigint }> = [];
  const current = getContractAddress(chainId, "PositionRegistry");
  const currentFrom = getContractDeploymentBlock(chainId, "PositionRegistry");
  if (current && currentFrom != null) {
    sources.push({ address: current, fromBlock: BigInt(currentFrom) });
  }
  const legacy = getLegacyCampaignFactory(chainId);
  if (
    legacy &&
    !sources.some(
      (source) => source.address.toLowerCase() === legacy.registry.toLowerCase(),
    )
  ) {
    sources.push({
      address: getAddress(legacy.registry),
      fromBlock: BigInt(legacy.deploymentBlock),
    });
  }
  return sources;
}

function fromBlockForRegistry(chainId: number, registry: Address) {
  const match = positionRegistrySources(chainId).find(
    (source) => source.address.toLowerCase() === registry.toLowerCase(),
  );
  if (match) return match.fromBlock;
  const legacy = getLegacyCampaignFactory(chainId);
  return BigInt(legacy?.deploymentBlock ?? 0);
}

async function campaignRegistry(
  publicClient: PublicClient,
  campaign: Address,
) {
  const registry = (await publicClient.readContract({
    address: campaign,
    abi: campaignAbi,
    functionName: "registry",
  })) as Address;
  return getAddress(registry);
}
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

/** Tipward sync in the background — list reads must not wait on it. */
function kickContractEventSync(
  publicClient: PublicClient,
  chainId: number,
  eventKeys: ("campaign_created" | "position_minted")[],
) {
  if (typeof window === "undefined") return;
  void ensureContractEventsIndexed({
    publicClient,
    chainId,
    eventKeys,
  }).catch(() => {
    /* EventIndexSync / next focus will retry */
  });
}

function kickYieldAllocatedSync(publicClient: PublicClient, chainId: number) {
  if (typeof window === "undefined") return;
  void ensureYieldAllocatedIndexed({ publicClient, chainId }).catch(() => {});
}

function recordedTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function metaFromDto(
  campaign: CampaignMetaDto,
  fallbackMarketKey: string | null,
  local: CampaignLocalMeta | null,
): CampaignLocalMeta | null {
  const name = campaign.name?.trim() ?? "";
  if (!name && !local) return null;
  if (!name) return local;
  const meta: CampaignLocalMeta = {
    name,
    description: campaign.description?.trim() ?? "",
    market: campaign.marketKey ?? fallbackMarketKey ?? local?.market ?? "",
    createdAt: recordedTime(campaign.createdAt) ?? local?.createdAt ?? 0,
    txHash: campaign.createdTxHash ?? local?.txHash ?? null,
  };
  writeCampaignLocalMeta(campaign.address, meta);
  return meta;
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
    return metaFromDto(campaign, fallbackMarketKey, local);
  } catch {
    return local;
  }
}

function bigintFromDecimalString(value: string | null | undefined): bigint {
  if (value == null || value === "") return BigInt(0);
  try {
    return BigInt(value);
  } catch {
    return BigInt(0);
  }
}

function summaryFromDto(dto: CampaignMetaDto): CampaignSummary | null {
  if (!dto.creator || !dto.id20 || !dto.gauge) {
    return null;
  }
  const address = getAddress(dto.address);
  const id20 = getAddress(dto.id20);
  const market = marketForId20(id20);
  const local = readCampaignLocalMeta(address);
  const meta = metaFromDto(dto, market.key, local);
  return {
    address,
    creator: getAddress(dto.creator),
    id20,
    gauge: getAddress(dto.gauge),
    maxRecipients: dto.maxRecipients ?? MERKLE_MAX_SEATS,
    blockNumber: BigInt(dto.createBlockNumber ?? 0),
    transactionHash: (dto.createdTxHash as `0x${string}` | null) ?? null,
    totalPrincipal: bigintFromDecimalString(dto.totalPrincipal),
    allocatedYield: bigintFromDecimalString(dto.allocatedYield),
    unallocatedYield: bigintFromDecimalString(dto.unallocatedYield),
    marketLabel: market.label,
    marketKey: meta?.market || market.key,
    meta,
  };
}

/** Attach market labels + meta; funds left at zero. */
async function attachSummaryMeta(
  chainId: number,
  rows: CreatedBaseRow[],
): Promise<CampaignSummary[]> {
  if (rows.length === 0) return [];
  const metas = await Promise.all(
    rows.map(async (row) => {
      const market = marketForId20(row.id20);
      return resolveCampaignMeta(chainId, row.address, market.key);
    }),
  );
  return rows.map((row, i) => {
    const market = marketForId20(row.id20);
    const meta = metas[i];
    return {
      ...row,
      totalPrincipal: BigInt(0),
      allocatedYield: BigInt(0),
      unallocatedYield: BigInt(0),
      marketLabel: market.label,
      marketKey: meta?.market || market.key,
      meta,
    } satisfies CampaignSummary;
  });
}

/** Multicall live principal / yield onto already-shaped summaries. */
export async function enrichCampaignFunds(
  publicClient: PublicClient,
  summaries: CampaignSummary[],
  opts?: { chainId?: number; writeSnapshot?: boolean },
): Promise<CampaignSummary[]> {
  if (summaries.length === 0) return [];

  const results = await publicClient.multicall({
    contracts: summaries.flatMap((row) => [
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
    ]),
    allowFailure: true,
  });

  const enriched = summaries.map((row, i) => {
    const base = i * 3;
    return {
      ...row,
      totalPrincipal:
        results[base]?.status === "success"
          ? (results[base].result as bigint)
          : row.totalPrincipal,
      allocatedYield:
        results[base + 1]?.status === "success"
          ? (results[base + 1].result as bigint)
          : row.allocatedYield,
      unallocatedYield:
        results[base + 2]?.status === "success"
          ? (results[base + 2].result as bigint)
          : row.unallocatedYield,
    } satisfies CampaignSummary;
  });

  const writeSnapshot = opts?.writeSnapshot !== false;
  const chainId = opts?.chainId ?? publicClient.chain?.id;
  if (writeSnapshot && chainId != null) {
    scheduleCampaignFundsSnapshot({
      chainId,
      campaigns: enriched.map((row) => ({
        address: row.address,
        totalPrincipal: row.totalPrincipal.toString(),
        allocatedYield: row.allocatedYield.toString(),
        unallocatedYield: row.unallocatedYield.toString(),
      })),
    });
  }

  return enriched;
}

async function enrichSummaries(
  publicClient: PublicClient,
  chainId: number,
  rows: CreatedBaseRow[],
): Promise<CampaignSummary[]> {
  const withMeta = await attachSummaryMeta(chainId, rows);
  return enrichCampaignFunds(publicClient, withMeta);
}

/** Prefer batched Postgres list (create ∪ meta). null = storage unavailable. */
async function fetchSummariesFromDb(
  chainId: number,
  creator?: Address,
): Promise<CampaignSummary[] | null> {
  if (typeof window === "undefined") return null;
  try {
    const { configured, campaigns } = await fetchCampaignsList(chainId, {
      creator: creator ? getAddress(creator) : undefined,
      limit: 1000,
    });
    if (!configured) return null;
    return campaigns
      .map(summaryFromDto)
      .filter((row): row is CampaignSummary => row != null);
  } catch {
    return null;
  }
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
        maxRecipients:
          args.maxRecipients == null
            ? MERKLE_MAX_SEATS
            : Number(args.maxRecipients),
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
): Promise<CreatedBaseRow[] | null> {
  if (typeof window === "undefined") return null;
  try {
    kickContractEventSync(publicClient, chainId, ["campaign_created"]);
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
      maxRecipients: row.maxRecipients || MERKLE_MAX_SEATS,
      blockNumber: BigInt(row.blockNumber),
      transactionHash: row.txHash,
    }));
  } catch {
    return null;
  }
}

async function finalizeSummaries(
  publicClient: PublicClient,
  chainId: number,
  rows: CreatedBaseRow[],
  funds: boolean,
): Promise<CampaignSummary[]> {
  if (funds) return enrichSummaries(publicClient, chainId, rows);
  return attachSummaryMeta(chainId, rows);
}

/** Growth special campaign is hidden from Discover / campaign lists. */
async function excludeGrowthCampaigns<T extends { address: Address }>(
  chainId: number,
  rows: T[],
): Promise<T[]> {
  if (typeof window === "undefined" || rows.length === 0) return rows;
  try {
    const res = await fetch(`/api/growth?chainId=${chainId}`, {
      cache: "no-store",
    });
    const json = (await res.json()) as {
      campaign?: { campaignAddress?: string } | null;
    };
    const growth = json.campaign?.campaignAddress?.toLowerCase();
    if (!growth) return rows;
    return rows.filter((row) => row.address.toLowerCase() !== growth);
  } catch {
    return rows;
  }
}

/**
 * Campaign list: Postgres (create ∪ meta) first, then index rows, then RPC.
 * Tipward sync is kicked in the background. Pass `funds: false` to paint
 * immediately and call `enrichCampaignFunds` afterward.
 * The active Growth special campaign is excluded.
 */
export async function fetchCampaignSummaries(
  publicClient: PublicClient,
  chainId: number,
  opts?: FetchCampaignSummariesOpts,
): Promise<CampaignSummary[]> {
  const funds = opts?.funds !== false;
  kickContractEventSync(publicClient, chainId, ["campaign_created"]);

  const fromDb = await fetchSummariesFromDb(chainId, opts?.creator);
  // null = storage unavailable → try index / RPC. [] is a successful empty DB.
  if (fromDb != null) {
    const filtered = await excludeGrowthCampaigns(chainId, fromDb);
    if (!funds) return filtered;
    return enrichCampaignFunds(publicClient, filtered);
  }

  const fromIndex = await fetchCreatedRowsFromIndex(
    publicClient,
    chainId,
    opts?.creator,
  );
  if (fromIndex != null) {
    const filtered = await excludeGrowthCampaigns(chainId, fromIndex);
    return finalizeSummaries(publicClient, chainId, filtered, funds);
  }

  const factories = campaignFactorySources(chainId);
  if (factories.length === 0) return [];

  const logs = (
    await Promise.all(
      factories.map((factory) =>
        getLogsChunked(publicClient, {
          address: factory.address,
          event: createdEventForFactory(chainId, factory.address),
          fromBlock: factory.fromBlock,
          toBlock: "latest",
        }),
      ),
    )
  ).flat();

  const parsed = await excludeGrowthCampaigns(
    chainId,
    parseCreatedLogs(logs as CreatedLog[], opts?.creator),
  );
  return finalizeSummaries(publicClient, chainId, parsed, funds);
}

export async function fetchCampaignsCreatedBy(
  publicClient: PublicClient,
  chainId: number,
  creator: Address,
  opts?: { funds?: boolean },
): Promise<CampaignSummary[]> {
  return fetchCampaignSummaries(publicClient, chainId, {
    creator,
    funds: opts?.funds,
  });
}

async function fetchMintedTokenIdsFromIndex(
  publicClient: PublicClient,
  chainId: number,
  campaign: Address,
  sponsor: Address,
  registry: Address,
  opts?: { kickSync?: boolean },
): Promise<bigint[] | null> {
  if (typeof window === "undefined") return null;
  try {
    // Tipward sync belongs to EventIndexSync. Kicking it on every detail paint
    // doubled signed-in RPC/API traffic (#23 / #24 wallet evidence).
    if (opts?.kickSync) {
      kickContractEventSync(publicClient, chainId, ["position_minted"]);
    }
    const { configured, rows } = await fetchIndexedEventRows<{
      tokenId: string;
      registry?: string;
    }>("position_minted", {
      chainId,
      vault: getAddress(campaign),
      to: getAddress(sponsor),
      limit: 1000,
    });
    if (!configured) return null;
    const registryLc = registry.toLowerCase();
    return [
      ...new Set(
        rows
          .filter(
            (row) =>
              !row.registry || row.registry.toLowerCase() === registryLc,
          )
          .map((r) => BigInt(r.tokenId)),
      ),
    ];
  } catch {
    return null;
  }
}

async function amountsForTokenIds(
  publicClient: PublicClient,
  registry: Address,
  tokenIds: bigint[],
): Promise<SponsorPosition[]> {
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

export async function fetchSponsorPositions(
  publicClient: PublicClient,
  chainId: number,
  campaign: Address,
  sponsor: Address,
  opts?: { allowRpcFallback?: boolean },
): Promise<SponsorPosition[]> {
  const registry = await campaignRegistry(publicClient, campaign);
  const fromBlock = fromBlockForRegistry(chainId, registry);

  const allowRpcFallback = opts?.allowRpcFallback !== false;
  let tokenIds: bigint[] = [];
  const fromIndex = await fetchMintedTokenIdsFromIndex(
    publicClient,
    chainId,
    campaign,
    sponsor,
    registry,
    { kickSync: false },
  );
  if (fromIndex != null) {
    tokenIds = fromIndex;
  } else if (allowRpcFallback) {
    const logs = await getLogsChunked(publicClient, {
      address: registry,
      event: mintedEvent,
      args: { vault: campaign, to: sponsor },
      fromBlock,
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

  return amountsForTokenIds(publicClient, registry, tokenIds);
}

async function fetchRecentAllocationsFromRpc(
  publicClient: PublicClient,
  campaign: Address,
  fromBlock: bigint,
  limit: number,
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

/**
 * Recent YieldAllocated rows for a campaign. Prefers the shared Postgres index
 * (`/api/index/events/yield_allocated`) so detail pages do not wait on serial
 * 10k-block eth_getLogs scans. Falls back to RPC only when the index is offline.
 */
export async function fetchRecentAllocations(
  publicClient: PublicClient,
  campaign: Address,
  fromBlock: bigint,
  limit = 12,
  chainId?: number,
): Promise<AllocationEvent[]> {
  if (typeof window !== "undefined" && chainId != null) {
    try {
      kickYieldAllocatedSync(publicClient, chainId);
      const { configured, rows } = await fetchIndexedEventRows<{
        recipient: Address;
        amount: string;
        blockNumber: number;
        txHash: `0x${string}`;
      }>("yield_allocated", {
        chainId,
        campaign,
        limit,
      });
      if (configured) {
        return rows.map((row) => ({
          recipient: getAddress(row.recipient),
          amount: BigInt(row.amount),
          blockNumber: BigInt(row.blockNumber),
          transactionHash: row.txHash,
        }));
      }
    } catch {
      /* fall through to RPC */
    }
  }

  return fetchRecentAllocationsFromRpc(
    publicClient,
    campaign,
    fromBlock,
    limit,
  );
}

export async function fetchCampaignDetail(
  publicClient: PublicClient,
  chainId: number,
  campaign: Address,
  viewer?: Address | null,
): Promise<CampaignDetail> {
  const address = getAddress(campaign);
  const factoryFrom = campaignFactorySources(chainId).reduce<number | null>(
    (earliest, source) => {
      const block = Number(source.fromBlock);
      if (earliest == null || block < earliest) return block;
      return earliest;
    },
    null,
  );

  const merkleCapable = await campaignSupportsMerkle(publicClient, address);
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
    merkleCapable
      ? Promise.resolve(BigInt(MERKLE_MAX_SEATS))
      : publicClient.readContract({
          address,
          abi: legacyCampaignAbi,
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
    // Index-only positions on the detail path: RPC getLogs fallback was the
    // main signed-in delay (Sponsor button ~16s in wallet evidence for #23).
    const [share, merkleClaimable, unsettledLeaves, balance, allowance, positions] =
      await Promise.all([
        merkleCapable
          ? Promise.resolve(BigInt(0))
          : publicClient.readContract({
              address,
              abi: legacyCampaignAbi,
              functionName: "shareOf",
              args: [viewer],
            }),
        merkleCapable
          ? fetchCampaignClaimable(publicClient, address, viewer)
          : Promise.resolve(BigInt(0)),
        merkleCapable
          ? fetchUnclaimedMerkleLeaves(
              publicClient,
              chainId,
              viewer,
              address,
            ).catch(() => [])
          : Promise.resolve([]),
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
        fetchSponsorPositions(publicClient, chainId, address, viewer, {
          allowRpcFallback: false,
        }),
      ]);
    const unsettledTotal = unsettledLeaves.reduce(
      (sum, leaf) => sum + BigInt(leaf.amount),
      BigInt(0),
    );
    viewerShareOf = (share as bigint) + merkleClaimable + unsettledTotal;
    viewerId20Balance = balance as bigint;
    viewerId20Allowance = allowance as bigint;
    viewerPositions = positions;
  }

  const market = marketForId20(id20Addr);

  // Meta + allocations in parallel. Allocations prefer the index so the detail
  // page is not blocked on serial factory→tip getLogs chunks.
  const [meta, recentAllocations] = await Promise.all([
    resolveCampaignMeta(chainId, address, market.key),
    fetchRecentAllocations(
      publicClient,
      address,
      BigInt(factoryFrom ?? 0),
      12,
      chainId,
    ),
  ]);

  const detail = {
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
    meta,
    id20Symbol: String(symbolResult),
    id20Decimals: Number(decimalsResult),
    viewerShareOf,
    viewerId20Balance,
    viewerId20Allowance,
    viewerPositions,
    recentAllocations,
  } satisfies CampaignDetail;

  scheduleCampaignFundsSnapshot({
    chainId,
    campaigns: [
      {
        address: detail.address,
        totalPrincipal: detail.totalPrincipal.toString(),
        allocatedYield: detail.allocatedYield.toString(),
        unallocatedYield: detail.unallocatedYield.toString(),
        accruedYield: detail.accruedYield.toString(),
        registry: detail.registry,
        id20Symbol: detail.id20Symbol,
        id20Decimals: detail.id20Decimals,
      },
    ],
  });

  return detail;
}

export type ClaimableCampaign = CampaignSummary & {
  /** Ballot `shareOf` plus settled claimable and unsettled Merkle leaves. */
  shareOf: bigint;
  ballotShare: bigint;
  merkleClaimable: bigint;
  merkleLeaves: Array<{
    roundId: string;
    index: number;
    account: string;
    amount: string;
    proof: `0x${string}`[];
  }>;
};

/** Campaigns where `recipient` has a positive shareOf, claimable, or unsettled Merkle leaf. */
export async function fetchCampaignsWithShareFor(
  publicClient: PublicClient,
  chainId: number,
  recipient: Address,
): Promise<ClaimableCampaign[]> {
  // Scan every listed campaign so leftover ballot shares on the old factory
  // still appear even when YieldAllocated indexing is incomplete.
  let candidates = await fetchCampaignSummaries(publicClient, chainId, {
    funds: false,
  });

  const [merkleLeaves, storedLeaves] = await Promise.all([
    fetchUnclaimedMerkleLeaves(publicClient, chainId, recipient).catch(
      () => [],
    ),
    fetchMerkleLeavesForCampaignAccount(chainId, recipient).catch(() => []),
  ]);

  const byAddr = new Map(
    candidates.map((c) => [c.address.toLowerCase(), c] as const),
  );
  const missing = [
    ...new Set(
      [...merkleLeaves, ...storedLeaves]
        .map((leaf) => leaf.campaign.toLowerCase())
        .filter((addr) => !byAddr.has(addr)),
    ),
  ];
  if (missing.length > 0) {
    const all =
      (await fetchCampaignSummaries(publicClient, chainId, { funds: false })) ??
      [];
    for (const summary of all) {
      if (missing.includes(summary.address.toLowerCase())) {
        byAddr.set(summary.address.toLowerCase(), summary);
      }
    }
  }
  candidates = [...byAddr.values()];
  if (candidates.length === 0) return [];

  // Claims UI shows pool + share; enrich funds in parallel with shareOf/claimable.
  const [withFunds, shares, claimables] = await Promise.all([
    enrichCampaignFunds(publicClient, candidates),
    publicClient.multicall({
      contracts: candidates.map((c) => ({
        address: c.address,
        abi: legacyCampaignAbi,
        functionName: "shareOf" as const,
        args: [recipient] as const,
      })),
      allowFailure: true,
    }),
    publicClient.multicall({
      contracts: candidates.map((c) => ({
        address: c.address,
        abi: campaignAbi,
        functionName: "claimable" as const,
        args: [recipient] as const,
      })),
      allowFailure: true,
    }),
  ]);
  candidates = withFunds;

  const leavesByCampaign = new Map<string, typeof merkleLeaves>();
  for (const leaf of merkleLeaves) {
    const key = leaf.campaign.toLowerCase();
    const list = leavesByCampaign.get(key) ?? [];
    list.push(leaf);
    leavesByCampaign.set(key, list);
  }

  return candidates
    .map((c, i) => {
      const share =
        shares[i]?.status === "success"
          ? (shares[i].result as bigint)
          : BigInt(0);
      const settledClaimable =
        claimables[i]?.status === "success"
          ? (claimables[i].result as bigint)
          : BigInt(0);
      const leaves = leavesByCampaign.get(c.address.toLowerCase()) ?? [];
      const unsettled = leaves.reduce(
        (sum, leaf) => sum + BigInt(leaf.amount),
        BigInt(0),
      );
      const merkleClaimable = settledClaimable + unsettled;
      return {
        ...c,
        shareOf: share + merkleClaimable,
        ballotShare: share,
        merkleClaimable,
        merkleLeaves: leaves.map((leaf) => ({
          roundId: leaf.roundId,
          index: leaf.index,
          account: leaf.account,
          amount: leaf.amount,
          proof: leaf.proof,
        })),
      };
    })
    .filter((c) => c.shareOf > BigInt(0));
}

type IndexedMintRow = {
  tokenId: string;
  vault: string;
  to: string;
  registry?: string;
};

type MintRef = {
  registry: Address;
  tokenId: bigint;
};

function mintRefKey(ref: MintRef) {
  return `${ref.registry.toLowerCase()}:${ref.tokenId.toString()}`;
}

async function fetchMintRefsToSponsor(
  publicClient: PublicClient,
  chainId: number,
  sponsor: Address,
): Promise<MintRef[] | null> {
  if (typeof window === "undefined") return null;
  try {
    kickContractEventSync(publicClient, chainId, ["position_minted"]);
    const { configured, rows } = await fetchIndexedEventRows<IndexedMintRow>(
      "position_minted",
      {
        chainId,
        to: getAddress(sponsor),
        limit: 1000,
      },
    );
    if (!configured) return null;
    const fallbackRegistry = getContractAddress(chainId, "PositionRegistry");
    const refs = new Map<string, MintRef>();
    for (const row of rows) {
      const registryRaw = row.registry || fallbackRegistry;
      if (!registryRaw) continue;
      const ref = {
        registry: getAddress(registryRaw),
        tokenId: BigInt(row.tokenId),
      };
      refs.set(mintRefKey(ref), ref);
    }
    return [...refs.values()];
  } catch {
    return null;
  }
}

async function fetchMintRefsToSponsorFromRpc(
  publicClient: PublicClient,
  chainId: number,
  sponsor: Address,
): Promise<MintRef[]> {
  const refs = new Map<string, MintRef>();
  for (const source of positionRegistrySources(chainId)) {
    const logs = await getLogsChunked(publicClient, {
      address: source.address,
      event: mintedEvent,
      args: { to: sponsor },
      fromBlock: source.fromBlock,
      toBlock: "latest",
    });
    for (const log of logs) {
      const tokenId = (log as { args?: { tokenId?: bigint } }).args?.tokenId;
      if (tokenId == null) continue;
      const ref = { registry: source.address, tokenId };
      refs.set(mintRefKey(ref), ref);
    }
  }
  return [...refs.values()];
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
  const fromIndex = await fetchMintRefsToSponsor(
    publicClient,
    chainId,
    sponsor,
  );
  const mintRefs =
    fromIndex ??
    (await fetchMintRefsToSponsorFromRpc(publicClient, chainId, sponsor));

  if (mintRefs.length === 0) return [];

  const reads = await publicClient.multicall({
    contracts: mintRefs.flatMap((ref) => [
      {
        address: ref.registry,
        abi: positionRegistryAbi,
        functionName: "ownerOf" as const,
        args: [ref.tokenId] as const,
      },
      {
        address: ref.registry,
        abi: positionRegistryAbi,
        functionName: "amountOf" as const,
        args: [ref.tokenId] as const,
      },
      {
        address: ref.registry,
        abi: positionRegistryAbi,
        functionName: "vaultOf" as const,
        args: [ref.tokenId] as const,
      },
    ]),
    allowFailure: true,
  });

  const sponsorLc = sponsor.toLowerCase();
  const byVault = new Map<
    string,
    { vault: Address; positions: SponsorPosition[] }
  >();

  for (let i = 0; i < mintRefs.length; i++) {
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
    entry.positions.push({ tokenId: mintRefs[i].tokenId, amount });
    byVault.set(key, entry);
  }

  if (byVault.size === 0) return [];

  const vaults = [...byVault.values()];
  const fromDb = await fetchSummariesFromDb(chainId);
  const dbByVault = fromDb
    ? new Map(fromDb.map((s) => [s.address.toLowerCase(), s] as const))
    : null;

  const missingVaults = vaults.filter(
    (v) => !dbByVault?.has(v.vault.toLowerCase()),
  );

  let rpcByVault = new Map<string, CreatedBaseRow>();
  if (missingVaults.length > 0) {
    const metaReads = await publicClient.multicall({
      contracts: missingVaults.flatMap(({ vault }) => [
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
          abi: legacyCampaignAbi,
          functionName: "maxRecipients" as const,
        },
      ]),
      allowFailure: true,
    });

    for (let i = 0; i < missingVaults.length; i++) {
      const creatorRes = metaReads[i * 4];
      const id20Res = metaReads[i * 4 + 1];
      const gaugeRes = metaReads[i * 4 + 2];
      const maxRes = metaReads[i * 4 + 3];
      if (
        creatorRes?.status !== "success" ||
        id20Res?.status !== "success" ||
        gaugeRes?.status !== "success"
      ) {
        continue;
      }
      const row: CreatedBaseRow = {
        address: missingVaults[i].vault,
        creator: getAddress(creatorRes.result as Address),
        id20: getAddress(id20Res.result as Address),
        gauge: getAddress(gaugeRes.result as Address),
        maxRecipients:
          maxRes?.status === "success"
            ? Number(maxRes.result)
            : MERKLE_MAX_SEATS,
        blockNumber: BigInt(0),
        transactionHash: null,
      };
      rpcByVault.set(row.address.toLowerCase(), row);
    }
  }

  const baseRows: CreatedBaseRow[] = [];
  const seeded: CampaignSummary[] = [];
  for (const { vault } of vaults) {
    const key = vault.toLowerCase();
    const fromDbRow = dbByVault?.get(key);
    if (fromDbRow) {
      seeded.push(fromDbRow);
      continue;
    }
    const rpcRow = rpcByVault.get(key);
    if (rpcRow) baseRows.push(rpcRow);
  }

  const rpcSummaries =
    baseRows.length > 0
      ? await enrichSummaries(publicClient, chainId, baseRows)
      : [];
  const summaries = [
    ...(seeded.length > 0
      ? await enrichCampaignFunds(publicClient, seeded)
      : []),
    ...rpcSummaries,
  ];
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
