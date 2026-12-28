import { getBlockchainDate, getBlockchainISOString, getBlockchainTimeMs } from "@/lib/web3/blockchain-time";
import "server-only";

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { createPublicClient, getAddress, http, type Address } from "viem";
import {
  db,
  growthActivityRanks,
  idxCampaignCreated,
  idxCampaignInboundTransfer,
  idxGaugeRewardsClaimed,
  idxPositionMinted,
  idxYieldAllocated,
  isDatabaseConfigured,
  type GrowthActivityRankRow,
} from "@/lib/db";
import { currentEpoch } from "@/lib/epochs";
import { getId20Market } from "@/lib/markets/id20";
import { storageAddressKey } from "@/lib/storage/addresses";
import {
  getAppChain,
  mezoMainnetChain,
  mezoTestnetChain,
  type AppChainEnv,
} from "@/lib/web3/chains";
import {
  canEarnReferralRewards,
  canGenerateReflink,
  growthLevelConfig,
  levelFromPercentile,
} from "./config";

function chainEnv(chainId: number): AppChainEnv {
  if (chainId === mezoTestnetChain.id) return "testnet";
  if (chainId === mezoMainnetChain.id) return "mainnet";
  throw new Error(`Unsupported chainId ${chainId}`);
}

function chainForId(chainId: number) {
  if (chainId === mezoTestnetChain.id) return mezoTestnetChain;
  if (chainId === mezoMainnetChain.id) return mezoMainnetChain;
  throw new Error(`Unsupported chainId ${chainId}`);
}

/** Resolve RewardsBook epochs for allocation block numbers (table has no epoch col). */
async function epochsForBlocks(
  chainId: number,
  blockNumbers: number[],
): Promise<Map<number, number>> {
  const unique = [...new Set(blockNumbers)].filter((n) => Number.isFinite(n));
  const out = new Map<number, number>();
  if (unique.length === 0) return out;
  const chain = chainForId(chainId);
  const client = createPublicClient({
    chain,
    transport: http(chain.rpcUrls.default.http[0]),
  });
  // Small concurrency to stay friendly to public Mezo RPC.
  const concurrency = 8;
  for (let i = 0; i < unique.length; i += concurrency) {
    const slice = unique.slice(i, i + concurrency);
    const blocks = await Promise.all(
      slice.map((blockNumber) =>
        client.getBlock({ blockNumber: BigInt(blockNumber) }),
      ),
    );
    for (let j = 0; j < slice.length; j++) {
      out.set(slice[j]!, currentEpoch(Number(blocks[j]!.timestamp)));
    }
  }
  return out;
}

function toBigInt(value: string | number | bigint): bigint {
  if (typeof value === "bigint") return value;
  return BigInt(String(value));
}

/** Haircut weight Y/(Y+D). Returns 0 when both are zero. */
export function donationHaircutWeight(y: bigint, d: bigint): number {
  const denom = y + d;
  if (denom === BigInt(0)) return 0;
  // Use number for weight; amounts stay bigint until scaled carefully.
  // For large values, compute via integer micros: floor(claim * Y * 1e6 / (Y+D)) / 1e6
  return Number(y) / Number(denom);
}

/** Scale claim by Y/(Y+D) in integer micros (1e6). */
export function applyHaircut(claim: bigint, y: bigint, d: bigint): bigint {
  const denom = y + d;
  if (denom === BigInt(0) || claim === BigInt(0)) return BigInt(0);
  return (claim * y) / denom;
}

async function avMezomCampaignAddresses(chainId: number): Promise<string[]> {
  const market = getId20Market("avMEZOm", chainEnv(chainId));
  const id20 = storageAddressKey(market.id20);
  const rows = await db
    .select({ campaign: idxCampaignCreated.campaign })
    .from(idxCampaignCreated)
    .where(
      and(
        eq(idxCampaignCreated.chainId, chainId),
        eq(idxCampaignCreated.id20, id20),
      ),
    );
  return rows.map((r) => r.campaign);
}

async function sumGaugeClaimed(input: {
  chainId: number;
  campaign: string;
  epoch: number;
}): Promise<bigint> {
  const rows = await db
    .select({ claimed: idxGaugeRewardsClaimed.claimed })
    .from(idxGaugeRewardsClaimed)
    .where(
      and(
        eq(idxGaugeRewardsClaimed.chainId, input.chainId),
        eq(idxGaugeRewardsClaimed.campaign, input.campaign),
        eq(idxGaugeRewardsClaimed.epoch, input.epoch),
      ),
    );
  let total = BigInt(0);
  for (const row of rows) total += toBigInt(row.claimed);
  return total;
}

/**
 * Donations in an epoch = inbound Id20 transfers to the campaign whose tx is
 * not also a PositionMinted (vault=campaign) or GaugeRewardsClaimed.
 */
async function sumDonations(input: {
  chainId: number;
  campaign: string;
  epoch: number;
}): Promise<bigint> {
  const transfers = await db
    .select({
      txHash: idxCampaignInboundTransfer.txHash,
      amount: idxCampaignInboundTransfer.amount,
    })
    .from(idxCampaignInboundTransfer)
    .where(
      and(
        eq(idxCampaignInboundTransfer.chainId, input.chainId),
        eq(idxCampaignInboundTransfer.campaign, input.campaign),
        eq(idxCampaignInboundTransfer.epoch, input.epoch),
      ),
    );
  if (transfers.length === 0) return BigInt(0);

  const txHashes = [...new Set(transfers.map((t) => t.txHash))];

  const [mintRows, gaugeRows] = await Promise.all([
    db
      .select({ txHash: idxPositionMinted.txHash })
      .from(idxPositionMinted)
      .where(
        and(
          eq(idxPositionMinted.chainId, input.chainId),
          eq(idxPositionMinted.vault, input.campaign),
          inArray(idxPositionMinted.txHash, txHashes),
        ),
      ),
    db
      .select({ txHash: idxGaugeRewardsClaimed.txHash })
      .from(idxGaugeRewardsClaimed)
      .where(
        and(
          eq(idxGaugeRewardsClaimed.chainId, input.chainId),
          eq(idxGaugeRewardsClaimed.campaign, input.campaign),
          inArray(idxGaugeRewardsClaimed.txHash, txHashes),
        ),
      ),
  ]);

  const excluded = new Set([
    ...mintRows.map((r) => r.txHash),
    ...gaugeRows.map((r) => r.txHash),
  ]);

  let total = BigInt(0);
  for (const row of transfers) {
    if (excluded.has(row.txHash)) continue;
    total += toBigInt(row.amount);
  }
  return total;
}

const haircutCache = new Map<string, { y: bigint; d: bigint }>();

async function haircutParts(input: {
  chainId: number;
  campaign: string;
  epoch: number;
}): Promise<{ y: bigint; d: bigint }> {
  const key = `${input.chainId}:${input.campaign}:${input.epoch}`;
  const cached = haircutCache.get(key);
  if (cached) return cached;
  const [y, d] = await Promise.all([
    sumGaugeClaimed(input),
    sumDonations(input),
  ]);
  const parts = { y, d };
  haircutCache.set(key, parts);
  return parts;
}

/** Clear in-process haircut cache (e.g. after cron / tests). */
export function clearGrowthHaircutCache() {
  haircutCache.clear();
}

/**
 * Donation-haircut-weighted avMEZOm activity for a wallet.
 * Scores `YieldAllocated` (creator reward receipt), so unclaimed share still
 * counts toward levels / reflink eligibility.
 */
export async function weightedClaimedForWallet(input: {
  chainId: number;
  wallet: string;
  /** Omit for lifetime sum across epochs. */
  epoch?: number;
}): Promise<bigint> {
  if (!isDatabaseConfigured()) return BigInt(0);
  const campaigns = await avMezomCampaignAddresses(input.chainId);
  if (campaigns.length === 0) return BigInt(0);

  const rows = await db
    .select({
      campaign: idxYieldAllocated.campaign,
      blockNumber: idxYieldAllocated.blockNumber,
      amount: idxYieldAllocated.amount,
    })
    .from(idxYieldAllocated)
    .where(
      and(
        eq(idxYieldAllocated.chainId, input.chainId),
        eq(idxYieldAllocated.recipient, storageAddressKey(input.wallet)),
        inArray(idxYieldAllocated.campaign, campaigns),
      ),
    );
  if (rows.length === 0) return BigInt(0);

  const epochs = await epochsForBlocks(
    input.chainId,
    rows.map((r) => r.blockNumber),
  );

  let total = BigInt(0);
  for (const row of rows) {
    const epoch = epochs.get(row.blockNumber);
    if (epoch == null) continue;
    if (input.epoch != null && epoch !== input.epoch) continue;
    const { y, d } = await haircutParts({
      chainId: input.chainId,
      campaign: row.campaign,
      epoch,
    });
    total += applyHaircut(toBigInt(row.amount), y, d);
  }
  return total;
}

export type WalletRank = {
  wallet: Address;
  lifetimeScore: string;
  percentile: number;
  level: 1 | 2 | 3 | 4 | 5;
  levelName: string;
  canGenerateReflink: boolean;
  canEarnRewards: boolean;
  computedAt: string;
};

function mapRank(row: GrowthActivityRankRow): WalletRank {
  const level = Math.min(5, Math.max(1, row.level)) as 1 | 2 | 3 | 4 | 5;
  return {
    wallet: getAddress(row.wallet),
    lifetimeScore: String(row.lifetimeScore),
    percentile: row.percentile,
    level,
    levelName: row.levelName,
    canGenerateReflink: canGenerateReflink(row.percentile),
    canEarnRewards: canEarnReferralRewards(row.percentile),
    computedAt: row.computedAt.toISOString(),
  };
}

/**
 * Recompute lifetime weighted scores → percentiles → levels for all active
 * avMEZOm allocatees with score > 0 (YieldAllocated, donation-haircut).
 */
export async function computeLifetimeRanks(
  chainId = getAppChain().id,
): Promise<{ scored: number; computedAt: string }> {
  if (!isDatabaseConfigured()) {
    return { scored: 0, computedAt: await getBlockchainISOString() };
  }
  clearGrowthHaircutCache();

  const campaigns = await avMezomCampaignAddresses(chainId);
  if (campaigns.length === 0) {
    await db
      .delete(growthActivityRanks)
      .where(eq(growthActivityRanks.chainId, chainId));
    return { scored: 0, computedAt: await getBlockchainISOString() };
  }

  const allocRows = await db
    .select({
      recipient: idxYieldAllocated.recipient,
      campaign: idxYieldAllocated.campaign,
      blockNumber: idxYieldAllocated.blockNumber,
      amount: idxYieldAllocated.amount,
    })
    .from(idxYieldAllocated)
    .where(
      and(
        eq(idxYieldAllocated.chainId, chainId),
        inArray(idxYieldAllocated.campaign, campaigns),
      ),
    );

  const epochs = await epochsForBlocks(
    chainId,
    allocRows.map((r) => r.blockNumber),
  );

  const scores = new Map<string, bigint>();
  for (const row of allocRows) {
    const epoch = epochs.get(row.blockNumber);
    if (epoch == null) continue;
    const { y, d } = await haircutParts({
      chainId,
      campaign: row.campaign,
      epoch,
    });
    const weighted = applyHaircut(toBigInt(row.amount), y, d);
    if (weighted === BigInt(0)) continue;
    scores.set(
      row.recipient,
      (scores.get(row.recipient) ?? BigInt(0)) + weighted,
    );
  }

  const ranked = [...scores.entries()]
    .filter(([, score]) => score > BigInt(0))
    .sort((a, b) => (a[1] > b[1] ? -1 : a[1] < b[1] ? 1 : 0));

  const n = ranked.length;
  const computedAt = await getBlockchainDate(chainId);

  await db
    .delete(growthActivityRanks)
    .where(eq(growthActivityRanks.chainId, chainId));

  if (n === 0) {
    return { scored: 0, computedAt: computedAt.toISOString() };
  }

  // Percentile = % of scored wallets with strictly lower score.
  const values = ranked.map(([wallet, score]) => {
    let strictlyBelow = 0;
    for (const [, other] of ranked) {
      if (other < score) strictlyBelow += 1;
    }
    const pct =
      n <= 1 ? 100 : Math.min(100, Math.floor((strictlyBelow * 100) / n));
    const { level, levelName } = levelFromPercentile(pct);
    return {
      chainId,
      wallet,
      lifetimeScore: score.toString(),
      percentile: pct,
      level,
      levelName,
      computedAt,
    };
  });

  // Batch insert
  const chunk = 200;
  for (let i = 0; i < values.length; i += chunk) {
    await db.insert(growthActivityRanks).values(values.slice(i, i + chunk));
  }

  return { scored: values.length, computedAt: computedAt.toISOString() };
}

async function ranksAreFresh(
  chainId: number,
): Promise<GrowthActivityRankRow | null> {
  const [row] = await db
    .select()
    .from(growthActivityRanks)
    .where(eq(growthActivityRanks.chainId, chainId))
    .orderBy(desc(growthActivityRanks.computedAt))
    .limit(1);
  if (!row) return null;
  const maxAgeMs = growthLevelConfig().rankMaxAgeSec * 1000;
  const age = (await getBlockchainTimeMs(chainId)) - row.computedAt.getTime();
  if (age < 0 || age > maxAgeMs) return null;
  return row;
}

export async function ensureLifetimeRanks(
  chainId = getAppChain().id,
  options?: { force?: boolean },
): Promise<{ scored: number; computedAt: string; refreshed: boolean }> {
  if (!isDatabaseConfigured()) {
    return { scored: 0, computedAt: await getBlockchainISOString(), refreshed: false };
  }
  if (!options?.force) {
    const fresh = await ranksAreFresh(chainId);
    if (fresh) {
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(growthActivityRanks)
        .where(eq(growthActivityRanks.chainId, chainId));
      return {
        scored: Number(count) || 0,
        computedAt: fresh.computedAt.toISOString(),
        refreshed: false,
      };
    }
  }
  const result = await computeLifetimeRanks(chainId);
  return { ...result, refreshed: true };
}

export async function getWalletRank(
  wallet: string,
  chainId = getAppChain().id,
): Promise<WalletRank | null> {
  if (!isDatabaseConfigured()) return null;
  await ensureLifetimeRanks(chainId);
  const [row] = await db
    .select()
    .from(growthActivityRanks)
    .where(
      and(
        eq(growthActivityRanks.chainId, chainId),
        eq(growthActivityRanks.wallet, storageAddressKey(wallet)),
      ),
    )
    .limit(1);
  return row ? mapRank(row) : null;
}

export async function listRewardEligibleWallets(
  chainId = getAppChain().id,
): Promise<Set<string>> {
  if (!isDatabaseConfigured()) return new Set();
  await ensureLifetimeRanks(chainId);
  const minPct = growthLevelConfig().rewardPercentile;
  const rows = await db
    .select({ wallet: growthActivityRanks.wallet })
    .from(growthActivityRanks)
    .where(
      and(
        eq(growthActivityRanks.chainId, chainId),
        sql`${growthActivityRanks.percentile} >= ${minPct}`,
      ),
    );
  return new Set(rows.map((r) => r.wallet));
}
