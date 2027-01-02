import "server-only";

import { eq } from "drizzle-orm";
import { getAddress, isAddress, type Address } from "viem";
import {
  allocationLeaves,
  allocationRounds,
  contributionProofs,
  db,
  faucetClaims,
  googleWalletLinks,
  growthActivityRanks,
  growthCampaigns,
  idxCampaignCreated,
  idxCampaignInboundTransfer,
  idxGaugeRewardsClaimed,
  idxMerkleClaimed,
  idxPositionMinted,
  idxYieldAllocated,
  idxYieldClaimed,
  isDatabaseConfigured,
  matchboxProfiles,
  referralCodes,
  referrals,
} from "@/lib/db";
import { storageAddressKey } from "@/lib/storage/addresses";
import { getAppChain } from "@/lib/web3/chains";
import { ensureLifetimeRanks } from "./activity";

export const GROWTH_LEADERBOARD_PAGE_SIZE = 10;
export const GROWTH_LEADERBOARD_MAX_PAGE_SIZE = 50;

export type GrowthLeaderboardRow = {
  rank: number;
  wallet: Address;
  level: number | null;
  levelName: string;
  percentile: number | null;
  lifetimeScore: string | null;
};

export type GrowthLeaderboardPage = {
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  rows: GrowthLeaderboardRow[];
  you: GrowthLeaderboardRow | null;
};

function addWallet(into: Set<string>, value: string | null | undefined) {
  if (!value || !isAddress(value)) return;
  into.add(storageAddressKey(value));
}

function addWallets(
  into: Set<string>,
  rows: Array<{ wallet: string | null | undefined }>,
) {
  for (const row of rows) addWallet(into, row.wallet);
}

/**
 * Every wallet Mezucate has stored for this chain, plus chain-agnostic
 * Google / Matchbox / faucet links.
 */
async function listKnownGrowthWallets(chainId: number): Promise<Set<string>> {
  // One UNION keeps this on a single pooled connection (db max is 5).
  const rows = await db
    .select({ wallet: growthActivityRanks.wallet })
    .from(growthActivityRanks)
    .where(eq(growthActivityRanks.chainId, chainId))
    .union(
      db
        .select({ wallet: contributionProofs.contributor })
        .from(contributionProofs)
        .where(eq(contributionProofs.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: idxPositionMinted.to })
        .from(idxPositionMinted)
        .where(eq(idxPositionMinted.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: idxYieldAllocated.recipient })
        .from(idxYieldAllocated)
        .where(eq(idxYieldAllocated.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: idxYieldClaimed.recipient })
        .from(idxYieldClaimed)
        .where(eq(idxYieldClaimed.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: allocationLeaves.account })
        .from(allocationLeaves)
        .innerJoin(
          allocationRounds,
          eq(allocationLeaves.roundId, allocationRounds.id),
        )
        .where(eq(allocationRounds.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: idxMerkleClaimed.account })
        .from(idxMerkleClaimed)
        .where(eq(idxMerkleClaimed.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: idxCampaignCreated.creator })
        .from(idxCampaignCreated)
        .where(eq(idxCampaignCreated.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: idxCampaignInboundTransfer.fromWallet })
        .from(idxCampaignInboundTransfer)
        .where(eq(idxCampaignInboundTransfer.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: idxGaugeRewardsClaimed.caller })
        .from(idxGaugeRewardsClaimed)
        .where(eq(idxGaugeRewardsClaimed.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: referralCodes.referrer })
        .from(referralCodes)
        .innerJoin(
          growthCampaigns,
          eq(referralCodes.growthCampaignId, growthCampaigns.id),
        )
        .where(eq(growthCampaigns.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: referrals.referred })
        .from(referrals)
        .innerJoin(
          growthCampaigns,
          eq(referrals.growthCampaignId, growthCampaigns.id),
        )
        .where(eq(growthCampaigns.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: referrals.referrer })
        .from(referrals)
        .innerJoin(
          growthCampaigns,
          eq(referrals.growthCampaignId, growthCampaigns.id),
        )
        .where(eq(growthCampaigns.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: growthCampaigns.creatorWallet })
        .from(growthCampaigns)
        .where(eq(growthCampaigns.chainId, chainId)),
    )
    .union(
      db
        .select({ wallet: googleWalletLinks.walletAddress })
        .from(googleWalletLinks),
    )
    .union(
      db
        .select({ wallet: matchboxProfiles.walletAddress })
        .from(matchboxProfiles),
    )
    .union(
      db.select({ wallet: faucetClaims.walletAddress }).from(faucetClaims),
    );

  const wallets = new Set<string>();
  addWallets(wallets, rows);
  return wallets;
}

function compareLeaderboardRows(
  a: { wallet: string; lifetimeScore: string | null },
  b: { wallet: string; lifetimeScore: string | null },
): number {
  const aScored = a.lifetimeScore != null;
  const bScored = b.lifetimeScore != null;
  if (aScored !== bScored) return aScored ? -1 : 1;
  if (aScored && bScored) {
    const aScore = BigInt(a.lifetimeScore!);
    const bScore = BigInt(b.lifetimeScore!);
    if (aScore > bScore) return -1;
    if (aScore < bScore) return 1;
  }
  return a.wallet < b.wallet ? -1 : a.wallet > b.wallet ? 1 : 0;
}

export async function listGrowthLeaderboard(input: {
  chainId?: number;
  page?: number;
  pageSize?: number;
  wallet?: string | null;
}): Promise<GrowthLeaderboardPage> {
  const chainId = input.chainId ?? getAppChain().id;
  const pageSize = Math.min(
    GROWTH_LEADERBOARD_MAX_PAGE_SIZE,
    Math.max(1, input.pageSize ?? GROWTH_LEADERBOARD_PAGE_SIZE),
  );

  if (!isDatabaseConfigured()) {
    return {
      total: 0,
      page: 0,
      pageSize,
      pageCount: 1,
      rows: [],
      you: null,
    };
  }

  await ensureLifetimeRanks(chainId);

  const [wallets, rankRows] = await Promise.all([
    listKnownGrowthWallets(chainId),
    db
      .select()
      .from(growthActivityRanks)
      .where(eq(growthActivityRanks.chainId, chainId)),
  ]);

  const ranksByWallet = new Map(
    rankRows.map((row) => [row.wallet, row] as const),
  );
  for (const row of rankRows) wallets.add(row.wallet);

  const ranked = [...wallets]
    .map((wallet) => {
      const rank = ranksByWallet.get(wallet);
      return {
        wallet,
        lifetimeScore: rank ? String(rank.lifetimeScore) : null,
        percentile: rank?.percentile ?? null,
        level: rank?.level ?? null,
        levelName: rank?.levelName ?? "Unranked",
      };
    })
    .sort(compareLeaderboardRows)
    .map((row, index) => ({
      rank: index + 1,
      wallet: getAddress(row.wallet),
      level: row.level,
      levelName: row.levelName,
      percentile: row.percentile,
      lifetimeScore: row.lifetimeScore,
    }));

  const total = ranked.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize) || 1);
  const page = Math.min(Math.max(0, input.page ?? 0), pageCount - 1);
  const start = page * pageSize;
  const rows = ranked.slice(start, start + pageSize);

  let you: GrowthLeaderboardRow | null = null;
  if (input.wallet && isAddress(input.wallet)) {
    const key = storageAddressKey(input.wallet);
    you = ranked.find((row) => row.wallet.toLowerCase() === key) ?? null;
  }

  return { total, page, pageSize, pageCount, rows, you };
}
