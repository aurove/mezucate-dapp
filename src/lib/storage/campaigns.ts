import "server-only";

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  campaigns,
  contributionProofs,
  db,
  idxCampaignCreated,
  isDatabaseConfigured,
  type CampaignRow,
  type ContributionProofRow,
  type IdxCampaignCreatedRow,
} from "@/lib/db";
import { getAppChain } from "@/lib/web3/chains";
import { getBlockchainDate, getBlockTime } from "@/lib/web3/blockchain-time";
import { storageAddressKey } from "./addresses";

export function requireDatabase() {
  if (!isDatabaseConfigured()) {
    throw new Error(
      "DATABASE_URL is not configured. Set it to enable campaign storage.",
    );
  }
}

/**
 * Off-chain meta joined with indexed create-event facts.
 * On-chain create fields are null until the create event is linked.
 * Funds snapshot fields are null until the first client write-back.
 */
export type ResolvedCampaignMeta = {
  chainId: number;
  address: string;
  name: string;
  description: string;
  marketKey: string | null;
  createTxHash: string | null;
  createLogIndex: number | null;
  /** From idx_campaign_created when linked. */
  creator: string | null;
  id20: string | null;
  gauge: string | null;
  maxRecipients: number | null;
  createBlockNumber: number | null;
  /** Alias of createTxHash for API compatibility. */
  createdTxHash: string | null;
  /** Display-cache funds (decimal strings); null until snapshotted. */
  totalPrincipal: string | null;
  allocatedYield: string | null;
  unallocatedYield: string | null;
  accruedYield: string | null;
  registry: string | null;
  id20Symbol: string | null;
  id20Decimals: number | null;
  fundsUpdatedAt: Date | null;
  migratedTo: string | null;
  migratedFrom: string | null;
  migrationNotice: string | null;
  createdAt: Date;
  updatedAt: Date;
  linked: boolean;
};

function mapFundsFromRow(row: CampaignRow | null | undefined): Pick<
  ResolvedCampaignMeta,
  | "totalPrincipal"
  | "allocatedYield"
  | "unallocatedYield"
  | "accruedYield"
  | "registry"
  | "id20Symbol"
  | "id20Decimals"
  | "fundsUpdatedAt"
> {
  return {
    totalPrincipal: row?.totalPrincipal ?? null,
    allocatedYield: row?.allocatedYield ?? null,
    unallocatedYield: row?.unallocatedYield ?? null,
    accruedYield: row?.accruedYield ?? null,
    registry: row?.registry ?? null,
    id20Symbol: row?.id20Symbol ?? null,
    id20Decimals: row?.id20Decimals ?? null,
    fundsUpdatedAt: row?.fundsUpdatedAt ?? null,
  };
}

function mapResolved(
  row: CampaignRow,
  created: IdxCampaignCreatedRow | null,
): ResolvedCampaignMeta {
  return {
    chainId: row.chainId,
    address: row.address,
    name: row.name,
    description: row.description,
    marketKey: row.marketKey,
    createTxHash: row.createTxHash,
    createLogIndex: row.createLogIndex,
    creator: created?.creator ?? null,
    id20: created?.id20 ?? null,
    gauge: created?.gauge ?? null,
    maxRecipients: created?.maxRecipients ?? null,
    createBlockNumber: created?.blockNumber ?? null,
    createdTxHash: row.createTxHash,
    ...mapFundsFromRow(row),
    migratedTo: row.migratedTo ?? null,
    migratedFrom: row.migratedFrom ?? null,
    migrationNotice: row.migrationNotice ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    linked: Boolean(row.createTxHash && created),
  };
}

function emptyMigrationPointer(): Pick<
  ResolvedCampaignMeta,
  "migratedTo" | "migratedFrom" | "migrationNotice"
> {
  return {
    migratedTo: null,
    migratedFrom: null,
    migrationNotice: null,
  };
}

function emptyFundsSnapshot(): Pick<
  ResolvedCampaignMeta,
  | "totalPrincipal"
  | "allocatedYield"
  | "unallocatedYield"
  | "accruedYield"
  | "registry"
  | "id20Symbol"
  | "id20Decimals"
  | "fundsUpdatedAt"
> {
  return mapFundsFromRow(null);
}

async function findCreateEvent(chainId: number, campaign: string) {
  const address = storageAddressKey(campaign);
  const rows = await db
    .select()
    .from(idxCampaignCreated)
    .where(
      and(
        eq(idxCampaignCreated.chainId, chainId),
        eq(idxCampaignCreated.campaign, address),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function isIndexedCampaign(
  chainId: number,
  campaign: string,
): Promise<boolean> {
  requireDatabase();
  return (await findCreateEvent(chainId, campaign)) != null;
}

export async function getCampaignMeta(
  chainId: number,
  campaign: string,
): Promise<ResolvedCampaignMeta | null> {
  requireDatabase();
  const address = storageAddressKey(campaign);
  const rows = await db
    .select({
      meta: campaigns,
      created: idxCampaignCreated,
    })
    .from(campaigns)
    .leftJoin(
      idxCampaignCreated,
      and(
        eq(campaigns.chainId, idxCampaignCreated.chainId),
        eq(campaigns.createTxHash, idxCampaignCreated.txHash),
        eq(campaigns.createLogIndex, idxCampaignCreated.logIndex),
      ),
    )
    .where(and(eq(campaigns.chainId, chainId), eq(campaigns.address, address)))
    .limit(1);

  const hit = rows[0];
  if (!hit) return null;
  return mapResolved(hit.meta, hit.created);
}

/**
 * Prefer the app chain, then any chain that has off-chain meta for this address.
 * Used for page SEO so share cards still resolve when chain env differs.
 */
export async function getCampaignMetaPreferAppChain(
  campaign: string,
  chainId = getAppChain().id,
): Promise<ResolvedCampaignMeta | null> {
  if (!isDatabaseConfigured()) return null;
  const preferred = await getCampaignMeta(chainId, campaign);
  if (preferred) return preferred;

  const address = storageAddressKey(campaign);
  const rows = await db
    .select({
      meta: campaigns,
      created: idxCampaignCreated,
    })
    .from(campaigns)
    .leftJoin(
      idxCampaignCreated,
      and(
        eq(campaigns.chainId, idxCampaignCreated.chainId),
        eq(campaigns.createTxHash, idxCampaignCreated.txHash),
        eq(campaigns.createLogIndex, idxCampaignCreated.logIndex),
      ),
    )
    .where(eq(campaigns.address, address))
    .orderBy(desc(campaigns.updatedAt))
    .limit(1);

  const hit = rows[0];
  if (!hit) return null;
  return mapResolved(hit.meta, hit.created);
}

const listMetasCache = new Map<
  string,
  { at: number; rows: ResolvedCampaignMeta[] }
>();
const LIST_METAS_CACHE_TTL_MS = 15_000;

function listMetasCacheKey(input: {
  chainId: number;
  creator?: string;
  limit: number;
  includeGrowth?: boolean;
}): string {
  return [
    input.chainId,
    input.creator ?? "",
    input.limit,
    input.includeGrowth ? "1" : "0",
  ].join(":");
}

/** Drop cached campaign lists (call after signed meta writes if needed). */
export function invalidateCampaignListCache() {
  listMetasCache.clear();
}

/**
 * List campaigns for a chain from Postgres (create-event rows ∪ optional meta
 * ∪ funds snapshot). Starts from `idx_campaign_created` so every indexed
 * create appears even when the subscriber stub is missing. Clients still
 * refresh funds on-chain and write back via `/api/campaigns/funds-snapshot`.
 *
 * Short in-process TTL cache: live latency is dominated by Vercel↔Supabase
 * (eu-north-1) RTT; warm isolates should not pay that on every Discover paint.
 */
export async function listCampaignMetas(input: {
  chainId: number;
  creator?: string;
  limit?: number;
  /** Include the Growth special campaign (default false — hidden from Discover / lists). */
  includeGrowth?: boolean;
}): Promise<ResolvedCampaignMeta[]> {
  requireDatabase();
  const limit = Math.min(Math.max(input.limit ?? 200, 1), 1000);
  const creator = input.creator
    ? storageAddressKey(input.creator)
    : undefined;
  const cacheKey = listMetasCacheKey({
    chainId: input.chainId,
    creator,
    limit,
    includeGrowth: input.includeGrowth,
  });
  const cached = listMetasCache.get(cacheKey);
  if (cached && Date.now() - cached.at < LIST_METAS_CACHE_TTL_MS) {
    return cached.rows;
  }

  const { getActiveGrowthCampaignAddress } = await import("@/lib/growth");
  const [rows, growthAddress] = await Promise.all([
    db
      .select({
        created: idxCampaignCreated,
        meta: campaigns,
      })
      .from(idxCampaignCreated)
      .leftJoin(
        campaigns,
        and(
          eq(campaigns.chainId, idxCampaignCreated.chainId),
          eq(campaigns.createTxHash, idxCampaignCreated.txHash),
          eq(campaigns.createLogIndex, idxCampaignCreated.logIndex),
        ),
      )
      .where(
        creator
          ? and(
              eq(idxCampaignCreated.chainId, input.chainId),
              eq(idxCampaignCreated.creator, creator),
            )
          : eq(idxCampaignCreated.chainId, input.chainId),
      )
      .orderBy(desc(idxCampaignCreated.blockNumber))
      .limit(limit),
    input.includeGrowth
      ? Promise.resolve(null)
      : getActiveGrowthCampaignAddress(input.chainId),
  ]);

  const resolved = await Promise.all(rows
    .filter(
      ({ created }) =>
        !growthAddress || created.campaign !== growthAddress,
    )
    .map(async ({ created, meta }) => {
      if (meta) return mapResolved(meta, created);
      const now = new Date(
        (await getBlockTime(created.blockNumber, created.chainId)).timestampMs,
      );
      return {
        chainId: created.chainId,
        address: created.campaign,
        name: "",
        description: "",
        marketKey: null,
        createTxHash: created.txHash,
        createLogIndex: created.logIndex,
        creator: created.creator,
        id20: created.id20,
        gauge: created.gauge,
        maxRecipients: created.maxRecipients,
        createBlockNumber: created.blockNumber,
        createdTxHash: created.txHash,
        ...emptyFundsSnapshot(),
        ...emptyMigrationPointer(),
        createdAt: now,
        updatedAt: now,
        linked: true,
      } satisfies ResolvedCampaignMeta;
    }));

  listMetasCache.set(cacheKey, { at: Date.now(), rows: resolved });
  return resolved;
}

/**
 * When a CampaignCreated row is ingested, ensure the `campaigns` subscriber
 * row exists and is linked to that create-event PK.
 *
 * Fresh DBs get a stub (empty name/description) so every indexed campaign is
 * present for the frontend. Existing meta keeps its name/description; the
 * create-event FK is filled once via COALESCE (immutable thereafter).
 */
export async function linkCampaignMetaToCreateEvent(input: {
  chainId: number;
  campaign: string;
  txHash: string;
  logIndex: number;
}): Promise<boolean> {
  requireDatabase();
  const address = storageAddressKey(input.campaign);
  const txHash = input.txHash.toLowerCase();
  const createEvent = await findCreateEvent(input.chainId, address);
  const createdAt = createEvent
    ? new Date((await getBlockTime(createEvent.blockNumber, input.chainId)).timestampMs)
    : await getBlockchainDate(input.chainId);
  const now = sql`public.mezucate_blockchain_now()`;

  const [row] = await db
    .insert(campaigns)
    .values({
      chainId: input.chainId,
      address,
      name: "",
      description: "",
      marketKey: null,
      createTxHash: txHash,
      createLogIndex: input.logIndex,
      createdAt,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [campaigns.chainId, campaigns.address],
      set: {
        createTxHash: sql`coalesce(${campaigns.createTxHash}, ${txHash})`,
        createLogIndex: sql`coalesce(${campaigns.createLogIndex}, ${input.logIndex})`,
        updatedAt: now,
      },
    })
    .returning({ address: campaigns.address });

  return Boolean(row);
}

/**
 * Backfill subscriber stubs for every indexed CampaignCreated row that is
 * missing a `campaigns` row (or still unlinked). Safe to re-run.
 *
 * Prefer ingest-time `linkCampaignMetaToCreateEvent` for the hot path. Keep
 * this for one-off catch-up scripts — do not call it from GET /api/index/cursors.
 */
export async function ensureCampaignsSubscribedToCreateEvents(
  chainId?: number,
): Promise<number> {
  requireDatabase();
  const createdRows = chainId
    ? await db
        .select()
        .from(idxCampaignCreated)
        .where(eq(idxCampaignCreated.chainId, chainId))
    : await db.select().from(idxCampaignCreated);

  let touched = 0;
  for (const row of createdRows) {
    const ok = await linkCampaignMetaToCreateEvent({
      chainId: row.chainId,
      campaign: row.campaign,
      txHash: row.txHash,
      logIndex: row.logIndex,
    });
    if (ok) touched += 1;
  }
  return touched;
}

/**
 * Upsert off-chain name/description(/market_key). Links to idx_campaign_created
 * when present; never overwrites an existing create-event FK.
 */
function optionalAddressKey(value: string | null | undefined): string | null {
  if (value == null || value.trim() === "") return null;
  return storageAddressKey(value);
}

export async function upsertCampaignMeta(input: {
  chainId: number;
  address: string;
  name: string;
  description: string;
  marketKey?: string | null;
  migratedTo?: string | null;
  migratedFrom?: string | null;
  migrationNotice?: string | null;
}): Promise<ResolvedCampaignMeta> {
  requireDatabase();
  const address = storageAddressKey(input.address);
  const created = await findCreateEvent(input.chainId, address);
  const createdAt = created
    ? new Date((await getBlockTime(created.blockNumber, input.chainId)).timestampMs)
    : await getBlockchainDate(input.chainId);
  const now = sql`public.mezucate_blockchain_now()`;
  const migratedTo =
    input.migratedTo === undefined
      ? undefined
      : optionalAddressKey(input.migratedTo);
  const migratedFrom =
    input.migratedFrom === undefined
      ? undefined
      : optionalAddressKey(input.migratedFrom);
  const migrationNotice =
    input.migrationNotice === undefined
      ? undefined
      : input.migrationNotice?.trim() || null;

  if (migratedTo && migratedTo === address) {
    throw new Error("migratedTo cannot be the same campaign");
  }
  if (migratedFrom && migratedFrom === address) {
    throw new Error("migratedFrom cannot be the same campaign");
  }

  const [row] = await db
    .insert(campaigns)
    .values({
      chainId: input.chainId,
      address,
      name: input.name.trim(),
      description: input.description.trim(),
      marketKey: input.marketKey ?? null,
      migratedTo: migratedTo ?? null,
      migratedFrom: migratedFrom ?? null,
      migrationNotice: migrationNotice ?? null,
      createTxHash: created?.txHash ?? null,
      createLogIndex: created?.logIndex ?? null,
      createdAt,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [campaigns.chainId, campaigns.address],
      set: {
        name: input.name.trim(),
        description: input.description.trim(),
        marketKey: input.marketKey ?? null,
        ...(migratedTo !== undefined ? { migratedTo } : {}),
        ...(migratedFrom !== undefined ? { migratedFrom } : {}),
        ...(migrationNotice !== undefined ? { migrationNotice } : {}),
        // Immutable-when-set: only fill FK if still null (also enforced by trigger).
        ...(created
          ? {
              createTxHash: sql`coalesce(${campaigns.createTxHash}, ${created.txHash})`,
              createLogIndex: sql`coalesce(${campaigns.createLogIndex}, ${created.logIndex})`,
            }
          : {}),
        updatedAt: now,
      },
    })
    .returning();

  const linked =
    row.createTxHash != null
      ? await findCreateEvent(input.chainId, address)
      : created;
  invalidateCampaignListCache();
  return mapResolved(row, linked);
}

export const CAMPAIGN_FUNDS_SNAPSHOT_MAX_BATCH = 100;

export type CampaignFundsSnapshotInput = {
  address: string;
  totalPrincipal: string;
  allocatedYield: string;
  unallocatedYield: string;
  accruedYield?: string | null;
  registry?: string | null;
  id20Symbol?: string | null;
  id20Decimals?: number | null;
};

function assertNumericString(value: string, label: string): string {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Invalid ${label}`);
  }
  return trimmed;
}

/**
 * Write display-cache funds for known campaigns (indexed create and/or meta row).
 * Creates a linked stub when only `idx_campaign_created` exists. Rejects unknown
 * addresses. Not payout-authoritative — clients refresh from chain after paint.
 */
export async function upsertCampaignFundsSnapshot(input: {
  chainId: number;
  campaigns: CampaignFundsSnapshotInput[];
}): Promise<{ updated: number; skipped: string[] }> {
  requireDatabase();
  if (input.campaigns.length === 0) {
    return { updated: 0, skipped: [] };
  }
  if (input.campaigns.length > CAMPAIGN_FUNDS_SNAPSHOT_MAX_BATCH) {
    throw new Error(
      `Batch exceeds ${CAMPAIGN_FUNDS_SNAPSHOT_MAX_BATCH} campaigns`,
    );
  }

  const skipped: string[] = [];
  let updated = 0;
  const now = sql`public.mezucate_blockchain_now()`;

  for (const item of input.campaigns) {
    const address = storageAddressKey(item.address);
    const created = await findCreateEvent(input.chainId, address);
    const existing = await getCampaignMeta(input.chainId, address);
    if (!created && !existing) {
      skipped.push(address);
      continue;
    }

    if (created && !existing) {
      await linkCampaignMetaToCreateEvent({
        chainId: input.chainId,
        campaign: address,
        txHash: created.txHash,
        logIndex: created.logIndex,
      });
    }

    const totalPrincipal = assertNumericString(
      item.totalPrincipal,
      "totalPrincipal",
    );
    const allocatedYield = assertNumericString(
      item.allocatedYield,
      "allocatedYield",
    );
    const unallocatedYield = assertNumericString(
      item.unallocatedYield,
      "unallocatedYield",
    );
    const accruedYield =
      item.accruedYield == null || item.accruedYield === ""
        ? null
        : assertNumericString(item.accruedYield, "accruedYield");
    const registry =
      item.registry && item.registry.trim()
        ? storageAddressKey(item.registry)
        : null;
    const id20Symbol = item.id20Symbol?.trim() || null;
    const id20Decimals =
      item.id20Decimals == null
        ? null
        : Number.isInteger(item.id20Decimals) &&
            item.id20Decimals >= 0 &&
            item.id20Decimals <= 36
          ? item.id20Decimals
          : (() => {
              throw new Error("Invalid id20Decimals");
            })();

    await db
      .update(campaigns)
      .set({
        totalPrincipal,
        allocatedYield,
        unallocatedYield,
        accruedYield,
        registry,
        id20Symbol,
        id20Decimals,
        fundsUpdatedAt: now,
        updatedAt: now,
      })
      .where(
        and(eq(campaigns.chainId, input.chainId), eq(campaigns.address, address)),
      );
    updated += 1;
  }

  if (updated > 0) invalidateCampaignListCache();
  return { updated, skipped };
}

export async function listContributionProofs(input: {
  chainId: number;
  campaign: string;
  epoch?: number;
  limit?: number;
}): Promise<ContributionProofRow[]> {
  requireDatabase();
  const campaign = storageAddressKey(input.campaign);
  const limit = Math.min(Math.max(input.limit ?? 50, 1), 200);

  if (input.epoch != null) {
    return db
      .select()
      .from(contributionProofs)
      .where(
        and(
          eq(contributionProofs.chainId, input.chainId),
          eq(contributionProofs.campaign, campaign),
          eq(contributionProofs.epoch, input.epoch),
        ),
      )
      .orderBy(desc(contributionProofs.createdAt))
      .limit(limit);
  }

  return db
    .select()
    .from(contributionProofs)
    .where(
      and(
        eq(contributionProofs.chainId, input.chainId),
        eq(contributionProofs.campaign, campaign),
      ),
    )
    .orderBy(desc(contributionProofs.epoch), desc(contributionProofs.createdAt))
    .limit(limit);
}

/**
 * Total per-epoch proof submission counts per campaign (one row per
 * contributor×epoch). Keys are lowercase campaign addresses.
 */
export async function countContributionProofsByCampaigns(input: {
  chainId: number;
  campaigns: string[];
}): Promise<Record<string, number>> {
  requireDatabase();
  const campaigns = [
    ...new Set(
      input.campaigns
        .filter(Boolean)
        .map((c) => storageAddressKey(c)),
    ),
  ];
  const counts: Record<string, number> = Object.fromEntries(
    campaigns.map((c) => [c, 0]),
  );
  if (campaigns.length === 0) return counts;

  const rows = await db
    .select({
      campaign: contributionProofs.campaign,
      count: sql<number>`count(*)::int`,
    })
    .from(contributionProofs)
    .where(
      and(
        eq(contributionProofs.chainId, input.chainId),
        inArray(contributionProofs.campaign, campaigns),
      ),
    )
    .groupBy(contributionProofs.campaign);

  for (const row of rows) {
    counts[row.campaign] = Number(row.count) || 0;
  }
  return counts;
}

export async function getContributorProofForEpoch(input: {
  chainId: number;
  campaign: string;
  contributor: string;
  epoch: number;
}): Promise<ContributionProofRow | null> {
  requireDatabase();
  const rows = await db
    .select()
    .from(contributionProofs)
    .where(
      and(
        eq(contributionProofs.chainId, input.chainId),
        eq(contributionProofs.campaign, storageAddressKey(input.campaign)),
        eq(
          contributionProofs.contributor,
          storageAddressKey(input.contributor),
        ),
        eq(contributionProofs.epoch, input.epoch),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function insertContributionProof(input: {
  chainId: number;
  campaign: string;
  contributor: string;
  epoch: number;
  title: string;
  summary: string;
  proofUrl?: string | null;
  proofText?: string | null;
}): Promise<ContributionProofRow> {
  requireDatabase();
  const existing = await getContributorProofForEpoch({
    chainId: input.chainId,
    campaign: input.campaign,
    contributor: input.contributor,
    epoch: input.epoch,
  });
  if (existing) {
    throw new Error(
      `Already submitted a contribution proof for epoch ${input.epoch}`,
    );
  }

  const now = sql`public.mezucate_blockchain_now()`;
  const [row] = await db
    .insert(contributionProofs)
    .values({
      chainId: input.chainId,
      campaign: storageAddressKey(input.campaign),
      contributor: storageAddressKey(input.contributor),
      epoch: input.epoch,
      title: input.title.trim(),
      summary: input.summary.trim(),
      proofUrl: input.proofUrl?.trim() || null,
      proofText: input.proofText?.trim() || null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return row;
}
