import { getBlockchainSeconds } from "@/lib/web3/blockchain-time";
import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { getAddress, type Address } from "viem";
import {
  allocationLeaves,
  allocationRounds,
  contributionProofs,
  db,
  growthCampaigns,
  idxCampaignCreated,
  idxMerkleClaimed,
  idxPositionMinted,
  idxYieldAllocated,
  idxYieldClaimed,
  isDatabaseConfigured,
  referralCodes,
  referrals,
  type GrowthCampaignRow,
  type ReferralCodeRow,
  type ReferralRow,
} from "@/lib/db";
import { currentEpoch } from "@/lib/epochs";
import { storageAddressKey } from "@/lib/storage/addresses";
import { getAppChain } from "@/lib/web3/chains";
import {
  countScoredGrowthWallets,
  getWalletRank,
  listRewardEligibleWallets,
  weightedClaimedForWallet,
} from "./activity";
import {
  canEarnReferralRewards,
  canGenerateReflink,
  growthEnvConfig,
  growthGatesEnforced,
  growthLevelConfig,
  REFERRAL_CODE_ALPHABET,
  REFERRAL_CODE_LENGTH,
} from "./config";

export type GrowthCampaignPublic = {
  id: string;
  chainId: number;
  campaignAddress: Address;
  creatorWallet: Address;
  marketKey: string;
  name: string;
  status: string;
};

export type ReferrerEligibility = {
  /** True when the wallet may generate a referral code (percentile ≥ reflink). */
  eligible: boolean;
  reason:
    | "ok"
    | "no_activity"
    | "below_reflink_level"
    | "campaign_inactive"
    | "storage_offline";
  level: number | null;
  levelName: string | null;
  percentile: number | null;
  lifetimeScore: string | null;
  canEarnRewards: boolean;
  reflinkPercentile: number;
  rewardPercentile: number;
  gatesEnforced: boolean;
  gateMinUsers: number;
  scoredUsers: number;
};

export type ReferralActivityRow = {
  referred: Address;
  mezomClaimed: string;
  status: string;
  attributedAt: string;
};

function toPublic(row: GrowthCampaignRow): GrowthCampaignPublic {
  return {
    id: row.id,
    chainId: row.chainId,
    campaignAddress: getAddress(row.campaignAddress),
    creatorWallet: getAddress(row.creatorWallet),
    marketKey: row.marketKey,
    name: row.name,
    status: row.status,
  };
}

function randomReferralCode(): string {
  const bytes = new Uint8Array(REFERRAL_CODE_LENGTH);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < REFERRAL_CODE_LENGTH; i += 1) {
    out += REFERRAL_CODE_ALPHABET[bytes[i]! % REFERRAL_CODE_ALPHABET.length];
  }
  return out;
}

async function lookupIndexedCreator(
  chainId: number,
  campaignAddress: string,
): Promise<string | null> {
  const [row] = await db
    .select({ creator: idxCampaignCreated.creator })
    .from(idxCampaignCreated)
    .where(
      and(
        eq(idxCampaignCreated.chainId, chainId),
        eq(idxCampaignCreated.campaign, storageAddressKey(campaignAddress)),
      ),
    )
    .limit(1);
  return row?.creator ?? null;
}

/**
 * Point the active Growth Campaign at an on-chain Campaign.
 * Creator whitelist = that campaign's on-chain creator (indexed or provided).
 * Ends any other active growth row on the same chain.
 */
export async function registerGrowthCampaign(input: {
  chainId: number;
  campaignAddress: string;
  /** Bootstrap when create event is not indexed yet (deploy scripts). */
  creatorWallet?: string;
  name?: string;
}): Promise<GrowthCampaignRow> {
  if (!isDatabaseConfigured()) {
    throw new Error("DATABASE_URL is not configured");
  }

  const campaignKey = storageAddressKey(input.campaignAddress);
  const indexedCreator = await lookupIndexedCreator(
    input.chainId,
    campaignKey,
  );
  let creator: string;
  if (indexedCreator) {
    creator = indexedCreator;
  } else if (input.creatorWallet) {
    creator = storageAddressKey(input.creatorWallet);
  } else {
    throw new Error(
      "Cannot register Growth Campaign: on-chain creator not indexed and creatorWallet not provided",
    );
  }

  await db
    .update(growthCampaigns)
    .set({ status: "ended", updatedAt: sql`public.mezucate_blockchain_now()` })
    .where(
      and(
        eq(growthCampaigns.chainId, input.chainId),
        eq(growthCampaigns.status, "active"),
        sql`${growthCampaigns.campaignAddress} <> ${campaignKey}`,
      ),
    );

  const [upserted] = await db
    .insert(growthCampaigns)
    .values({
      chainId: input.chainId,
      campaignAddress: campaignKey,
      creatorWallet: creator,
      marketKey: "avMEZOm",
      name: input.name?.trim() || "Mezucate Growth Campaign",
      status: "active",
      discordMinDays: 30,
      updatedAt: sql`public.mezucate_blockchain_now()`,
    })
    .onConflictDoUpdate({
      target: [growthCampaigns.chainId, growthCampaigns.campaignAddress],
      set: {
        creatorWallet: creator,
        marketKey: "avMEZOm",
        name: input.name?.trim() || "Mezucate Growth Campaign",
        status: "active",
        updatedAt: sql`public.mezucate_blockchain_now()`,
      },
    })
    .returning();

  if (!upserted) {
    throw new Error("Failed to register Growth Campaign");
  }
  return upserted;
}

/** Ensure a growth campaign row exists from env when DB is empty for this chain. */
export async function ensureGrowthCampaign(
  chainId = getAppChain().id,
): Promise<GrowthCampaignRow | null> {
  if (!isDatabaseConfigured()) return null;

  const [existing] = await db
    .select()
    .from(growthCampaigns)
    .where(
      and(
        eq(growthCampaigns.chainId, chainId),
        eq(growthCampaigns.status, "active"),
      ),
    )
    .limit(1);
  if (existing) {
    // Keep creator_wallet aligned with indexed on-chain creator when available.
    const indexed = await lookupIndexedCreator(
      chainId,
      existing.campaignAddress,
    );
    if (indexed && indexed !== existing.creatorWallet) {
      const [updated] = await db
        .update(growthCampaigns)
        .set({ creatorWallet: indexed, updatedAt: sql`public.mezucate_blockchain_now()` })
        .where(eq(growthCampaigns.id, existing.id))
        .returning();
      return updated ?? existing;
    }
    return existing;
  }

  const env = growthEnvConfig(chainId);
  if (!env.campaignAddress) return null;

  try {
    return await registerGrowthCampaign({
      chainId,
      campaignAddress: env.campaignAddress,
      creatorWallet: env.creatorWallet ?? undefined,
    });
  } catch {
    return null;
  }
}

export async function getActiveGrowthCampaign(
  chainId = getAppChain().id,
): Promise<GrowthCampaignPublic | null> {
  const row = await ensureGrowthCampaign(chainId);
  return row ? toPublic(row) : null;
}

const growthAddressCache = new Map<
  number,
  { at: number; address: string | null }
>();
const GROWTH_ADDRESS_CACHE_TTL_MS = 30_000;

/**
 * Lowercase campaign address for list filters, or null when unset.
 *
 * Read-only + short TTL cache. List endpoints must not pay for
 * `ensureGrowthCampaign`'s creator-alignment round-trips on every request.
 */
export async function getActiveGrowthCampaignAddress(
  chainId = getAppChain().id,
): Promise<string | null> {
  if (!isDatabaseConfigured()) return null;
  const cached = growthAddressCache.get(chainId);
  if (cached && Date.now() - cached.at < GROWTH_ADDRESS_CACHE_TTL_MS) {
    return cached.address;
  }

  const [existing] = await db
    .select({ campaignAddress: growthCampaigns.campaignAddress })
    .from(growthCampaigns)
    .where(
      and(
        eq(growthCampaigns.chainId, chainId),
        eq(growthCampaigns.status, "active"),
      ),
    )
    .limit(1);

  let address: string | null = existing?.campaignAddress ?? null;
  if (!address) {
    const env = growthEnvConfig(chainId);
    const fromEnv = env.campaignAddress;
    address = fromEnv ? storageAddressKey(fromEnv) : null;
  }

  growthAddressCache.set(chainId, { at: Date.now(), address });
  return address;
}

export async function evaluateReferrerEligibility(
  wallet: string,
  chainId = getAppChain().id,
): Promise<ReferrerEligibility> {
  const levels = growthLevelConfig();
  const base = {
    level: null as number | null,
    levelName: null as string | null,
    percentile: null as number | null,
    lifetimeScore: null as string | null,
    canEarnRewards: false,
    reflinkPercentile: levels.reflinkPercentile,
    rewardPercentile: levels.rewardPercentile,
    gatesEnforced: true,
    gateMinUsers: levels.gateMinUsers,
    scoredUsers: 0,
  };

  const campaign = await ensureGrowthCampaign(chainId);
  if (!isDatabaseConfigured()) {
    return { eligible: false, reason: "storage_offline", ...base };
  }
  if (!campaign || campaign.status !== "active") {
    return { eligible: false, reason: "campaign_inactive", ...base };
  }

  const scoredUsers = await countScoredGrowthWallets(chainId);
  const gatesEnforced = growthGatesEnforced(scoredUsers);
  const withCounts = {
    ...base,
    gatesEnforced,
    scoredUsers,
  };

  const rank = await getWalletRank(wallet, chainId);
  if (!rank) {
    return { eligible: false, reason: "no_activity", ...withCounts };
  }

  const eligible = !gatesEnforced || canGenerateReflink(rank.percentile);
  return {
    eligible,
    reason: eligible ? "ok" : "below_reflink_level",
    level: rank.level,
    levelName: rank.levelName,
    percentile: rank.percentile,
    lifetimeScore: rank.lifetimeScore,
    canEarnRewards:
      !gatesEnforced || canEarnReferralRewards(rank.percentile),
    reflinkPercentile: levels.reflinkPercentile,
    rewardPercentile: levels.rewardPercentile,
    gatesEnforced,
    gateMinUsers: levels.gateMinUsers,
    scoredUsers,
  };
}

/**
 * A wallet is "new" when it has no prior Mezucate footprint on this chain:
 * proofs, positions, allocations, claims, Merkle leaves/settlements, or an
 * existing referral attribution.
 */
export async function isNewMezucateUser(
  wallet: string,
  chainId = getAppChain().id,
): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  const key = storageAddressKey(wallet);

  const [
    [proof],
    [mint],
    [alloc],
    [claim],
    [merkleLeaf],
    [merkleClaim],
    [priorReferral],
  ] = await Promise.all([
    db
      .select({ id: contributionProofs.id })
      .from(contributionProofs)
      .where(
        and(
          eq(contributionProofs.chainId, chainId),
          eq(contributionProofs.contributor, key),
        ),
      )
      .limit(1),
    db
      .select({ txHash: idxPositionMinted.txHash })
      .from(idxPositionMinted)
      .where(
        and(
          eq(idxPositionMinted.chainId, chainId),
          eq(idxPositionMinted.to, key),
        ),
      )
      .limit(1),
    db
      .select({ txHash: idxYieldAllocated.txHash })
      .from(idxYieldAllocated)
      .where(
        and(
          eq(idxYieldAllocated.chainId, chainId),
          eq(idxYieldAllocated.recipient, key),
        ),
      )
      .limit(1),
    db
      .select({ txHash: idxYieldClaimed.txHash })
      .from(idxYieldClaimed)
      .where(
        and(
          eq(idxYieldClaimed.chainId, chainId),
          eq(idxYieldClaimed.recipient, key),
        ),
      )
      .limit(1),
    db
      .select({ id: allocationLeaves.id })
      .from(allocationLeaves)
      .innerJoin(
        allocationRounds,
        eq(allocationLeaves.roundId, allocationRounds.id),
      )
      .where(
        and(
          eq(allocationRounds.chainId, chainId),
          eq(allocationLeaves.account, key),
        ),
      )
      .limit(1),
    db
      .select({ txHash: idxMerkleClaimed.txHash })
      .from(idxMerkleClaimed)
      .where(
        and(
          eq(idxMerkleClaimed.chainId, chainId),
          eq(idxMerkleClaimed.account, key),
        ),
      )
      .limit(1),
    db
      .select({ id: referrals.id })
      .from(referrals)
      .where(eq(referrals.referred, key))
      .limit(1),
  ]);

  return (
    !proof &&
    !mint &&
    !alloc &&
    !claim &&
    !merkleLeaf &&
    !merkleClaim &&
    !priorReferral
  );
}

export async function getOrCreateReferralCode(
  referrer: string,
  chainId = getAppChain().id,
): Promise<ReferralCodeRow> {
  if (!isDatabaseConfigured()) {
    throw new Error("DATABASE_URL is not configured");
  }
  const campaign = await ensureGrowthCampaign(chainId);
  if (!campaign || campaign.status !== "active") {
    throw new Error("Growth campaign is not active");
  }

  const eligibility = await evaluateReferrerEligibility(referrer, chainId);
  if (!eligibility.eligible) {
    throw new Error(`Referrer is not eligible (${eligibility.reason})`);
  }

  const referrerKey = storageAddressKey(referrer);
  const [existing] = await db
    .select()
    .from(referralCodes)
    .where(
      and(
        eq(referralCodes.growthCampaignId, campaign.id),
        eq(referralCodes.referrer, referrerKey),
      ),
    )
    .limit(1);
  if (existing) return existing;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = randomReferralCode();
    try {
      const [inserted] = await db
        .insert(referralCodes)
        .values({
          growthCampaignId: campaign.id,
          code,
          referrer: referrerKey,
        })
        .returning();
      if (inserted) return inserted;
    } catch {
      // unique code collision — retry
    }
  }
  throw new Error("Failed to allocate referral code");
}

export async function getReferralCodeForReferrer(
  referrer: string,
  chainId = getAppChain().id,
): Promise<ReferralCodeRow | null> {
  if (!isDatabaseConfigured()) return null;
  const campaign = await ensureGrowthCampaign(chainId);
  if (!campaign) return null;
  const [row] = await db
    .select()
    .from(referralCodes)
    .where(
      and(
        eq(referralCodes.growthCampaignId, campaign.id),
        eq(referralCodes.referrer, storageAddressKey(referrer)),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function getReferralCodeByCode(
  code: string,
): Promise<(ReferralCodeRow & { campaign: GrowthCampaignRow }) | null> {
  if (!isDatabaseConfigured()) return null;
  const normalized = code.trim().toUpperCase();
  const [row] = await db
    .select({
      code: referralCodes,
      campaign: growthCampaigns,
    })
    .from(referralCodes)
    .innerJoin(
      growthCampaigns,
      eq(referralCodes.growthCampaignId, growthCampaigns.id),
    )
    .where(eq(referralCodes.code, normalized))
    .limit(1);
  if (!row) return null;
  return { ...row.code, campaign: row.campaign };
}

export async function attributeReferral(input: {
  code: string;
  referred: string;
  chainId?: number;
}): Promise<ReferralRow> {
  if (!isDatabaseConfigured()) {
    throw new Error("DATABASE_URL is not configured");
  }
  const chainId = input.chainId ?? getAppChain().id;
  const found = await getReferralCodeByCode(input.code);
  if (!found || found.campaign.status !== "active") {
    throw new Error("Invalid or inactive referral code");
  }
  if (found.campaign.chainId !== chainId) {
    throw new Error("Referral code does not match this chain");
  }

  const referredKey = storageAddressKey(input.referred);
  if (referredKey === found.referrer) {
    throw new Error("Cannot refer yourself");
  }

  const isNew = await isNewMezucateUser(referredKey, chainId);
  if (!isNew) {
    throw new Error("Only new Mezucate users can be attributed");
  }

  const [existing] = await db
    .select()
    .from(referrals)
    .where(
      and(
        eq(referrals.growthCampaignId, found.growthCampaignId),
        eq(referrals.referred, referredKey),
      ),
    )
    .limit(1);
  if (existing) {
    if (existing.referrer !== found.referrer) {
      throw new Error("Wallet already attributed to another referrer");
    }
    return existing;
  }

  const [inserted] = await db
    .insert(referrals)
    .values({
      growthCampaignId: found.growthCampaignId,
      referrer: found.referrer,
      referred: referredKey,
      referralCode: found.code,
      status: "verified",
    })
    .returning();
  if (!inserted) throw new Error("Failed to attribute referral");
  return inserted;
}

/** Sum donation-haircut-weighted avMEZOm allocations for a wallet in an epoch. */
export async function claimedAvMezomForWallet(input: {
  chainId: number;
  wallet: string;
  epoch: number;
}): Promise<bigint> {
  return weightedClaimedForWallet(input);
}

export async function listReferralsForReferrer(input: {
  referrer: string;
  chainId?: number;
  epoch?: number;
}): Promise<{
  referrals: ReferralActivityRow[];
  totalClaimed: string;
  successfulCount: number;
}> {
  if (!isDatabaseConfigured()) {
    return { referrals: [], totalClaimed: "0", successfulCount: 0 };
  }
  const chainId = input.chainId ?? getAppChain().id;
  const epoch = input.epoch ?? currentEpoch(await getBlockchainSeconds());
  const campaign = await ensureGrowthCampaign(chainId);
  if (!campaign) {
    return { referrals: [], totalClaimed: "0", successfulCount: 0 };
  }

  const rows = await db
    .select()
    .from(referrals)
    .where(
      and(
        eq(referrals.growthCampaignId, campaign.id),
        eq(referrals.referrer, storageAddressKey(input.referrer)),
        eq(referrals.status, "verified"),
      ),
    );

  const activity: ReferralActivityRow[] = [];
  let total = BigInt(0);
  for (const row of rows) {
    const claimed = await claimedAvMezomForWallet({
      chainId,
      wallet: row.referred,
      epoch,
    });
    total += claimed;
    activity.push({
      referred: getAddress(row.referred),
      mezomClaimed: claimed.toString(),
      status: claimed > BigInt(0) ? "Verified" : "Pending",
      attributedAt: row.attributedAt.toISOString(),
    });
  }

  activity.sort((a, b) => {
    const diff = BigInt(b.mezomClaimed) - BigInt(a.mezomClaimed);
    if (diff > BigInt(0)) return 1;
    if (diff < BigInt(0)) return -1;
    return 0;
  });

  return {
    referrals: activity,
    totalClaimed: total.toString(),
    successfulCount: rows.length,
  };
}

export async function referrerActivityTotals(input: {
  chainId?: number;
  epoch?: number;
}): Promise<Array<{ referrer: Address; activity: bigint; referralCount: number }>> {
  if (!isDatabaseConfigured()) return [];
  const chainId = input.chainId ?? getAppChain().id;
  const epoch = input.epoch ?? currentEpoch(await getBlockchainSeconds());
  const campaign = await ensureGrowthCampaign(chainId);
  if (!campaign) return [];

  const rewardEligible = await listRewardEligibleWallets(chainId);
  if (rewardEligible.size === 0) return [];

  const rows = await db
    .select()
    .from(referrals)
    .where(
      and(
        eq(referrals.growthCampaignId, campaign.id),
        eq(referrals.status, "verified"),
      ),
    );

  const byReferrer = new Map<string, { activity: bigint; count: number }>();
  for (const row of rows) {
    if (!rewardEligible.has(row.referrer)) continue;
    const claimed = await claimedAvMezomForWallet({
      chainId,
      wallet: row.referred,
      epoch,
    });
    const prev = byReferrer.get(row.referrer) ?? {
      activity: BigInt(0),
      count: 0,
    };
    byReferrer.set(row.referrer, {
      activity: prev.activity + claimed,
      count: prev.count + 1,
    });
  }

  return [...byReferrer.entries()]
    .map(([referrer, v]) => ({
      referrer: getAddress(referrer),
      activity: v.activity,
      referralCount: v.count,
    }))
    .filter((r) => r.activity > BigInt(0))
    .sort((a, b) => (a.activity > b.activity ? -1 : a.activity < b.activity ? 1 : 0));
}

/**
 * Proportional allocation preview for the whitelisted creator.
 * Reward_r = R × (A_r / A_t). Index 0 receives leftover dust.
 */
export function buildProportionalAllocation(input: {
  referrers: Array<{ referrer: Address; activity: bigint }>;
  rewardPool: bigint;
  maxRecipients: number;
}): { recipients: Address[]; amounts: string[]; totalActivity: string } {
  const sorted = [...input.referrers]
    .filter((r) => r.activity > BigInt(0))
    .sort((a, b) => (a.activity > b.activity ? -1 : a.activity < b.activity ? 1 : 0))
    .slice(0, Math.max(1, input.maxRecipients));

  const totalActivity = sorted.reduce((acc, r) => acc + r.activity, BigInt(0));
  if (totalActivity === BigInt(0) || input.rewardPool <= BigInt(0) || sorted.length === 0) {
    return { recipients: [], amounts: [], totalActivity: "0" };
  }

  const recipients = sorted.map((r) => r.referrer);
  const amounts: bigint[] = new Array(sorted.length).fill(BigInt(0));
  let assigned = BigInt(0);
  for (let i = 1; i < sorted.length; i += 1) {
    const share = (input.rewardPool * sorted[i]!.activity) / totalActivity;
    amounts[i] = share;
    assigned += share;
  }
  amounts[0] = input.rewardPool - assigned;

  return {
    recipients,
    amounts: amounts.map((a) => a.toString()),
    totalActivity: totalActivity.toString(),
  };
}

export async function getReferralByReferred(
  referred: string,
  chainId = getAppChain().id,
): Promise<ReferralRow | null> {
  if (!isDatabaseConfigured()) return null;
  const campaign = await ensureGrowthCampaign(chainId);
  if (!campaign) return null;
  const [row] = await db
    .select()
    .from(referrals)
    .where(
      and(
        eq(referrals.growthCampaignId, campaign.id),
        eq(referrals.referred, storageAddressKey(referred)),
      ),
    )
    .limit(1);
  return row ?? null;
}

