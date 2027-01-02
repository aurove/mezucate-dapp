import { isAddress, type Address } from "viem";
import { getAppChain } from "@/lib/web3/chains";

/**
 * Optional env bootstrap for the active Growth Campaign (avMEZOm).
 * Creator is taken from the linked on-chain campaign when registered;
 * `MEZUCATE_GROWTH_CREATOR` is only a bootstrap fallback before the create
 * event is indexed.
 */
export function growthEnvConfig(chainId = getAppChain().id): {
  chainId: number;
  campaignAddress: Address | null;
  creatorWallet: Address | null;
} {
  const campaignRaw = process.env.MEZUCATE_GROWTH_CAMPAIGN?.trim() ?? "";
  const creatorRaw = process.env.MEZUCATE_GROWTH_CREATOR?.trim() ?? "";
  return {
    chainId,
    campaignAddress: isAddress(campaignRaw) ? (campaignRaw as Address) : null,
    creatorWallet: isAddress(creatorRaw) ? (creatorRaw as Address) : null,
  };
}

export const REFERRAL_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const REFERRAL_CODE_LENGTH = 8;
export const REFERRAL_COOKIE = "mz_ref";

const DEFAULT_LEVEL_NAMES = [
  "Novice",
  "Amateur",
  "Senior",
  "Professional",
  "Master",
] as const;

function parsePercentileEnv(raw: string | undefined, fallback: number): number {
  if (raw == null || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 100) return fallback;
  return Math.floor(n);
}

function parsePositiveIntEnv(raw: string | undefined, fallback: number): number {
  if (raw == null || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.floor(n);
}

/**
 * Activity-percentile gates and labels (env / Vercel only).
 * Percentile = % of scored wallets with strictly lower lifetime score.
 */
export function growthLevelConfig() {
  const reflinkPercentile = parsePercentileEnv(
    process.env.MEZUCATE_GROWTH_REFLINK_PERCENTILE,
    20,
  );
  const rewardPercentile = parsePercentileEnv(
    process.env.MEZUCATE_GROWTH_REWARD_PERCENTILE,
    60,
  );
  const rankMaxAgeSec = parsePositiveIntEnv(
    process.env.MEZUCATE_GROWTH_RANK_MAX_AGE_SEC,
    86_400,
  );
  const gateMinUsers = parsePositiveIntEnv(
    process.env.MEZUCATE_GROWTH_GATE_MIN_USERS,
    100,
  );

  const namesRaw = process.env.MEZUCATE_GROWTH_LEVEL_NAMES?.trim() ?? "";
  const names = namesRaw
    ? namesRaw.split(",").map((s) => s.trim()).filter(Boolean)
    : [...DEFAULT_LEVEL_NAMES];
  const levelNames =
    names.length === 5
      ? (names as [string, string, string, string, string])
      : ([...DEFAULT_LEVEL_NAMES] as [
          string,
          string,
          string,
          string,
          string,
        ]);

  return {
    /** Minimum percentile to generate/keep a referral code (default top 80%). */
    reflinkPercentile,
    /** Minimum percentile for reward-pool attribution (default top 40%). */
    rewardPercentile,
    /** Skip on-demand full recompute when cache newer than this. */
    rankMaxAgeSec,
    /**
     * Percentile gates stay off while scored wallets are at or below this
     * count. Gates switch on at gateMinUsers + 1 (default: the 101st user).
     */
    gateMinUsers,
    levelNames,
  };
}

/** True when percentile reflink/reward gates should apply. */
export function growthGatesEnforced(scoredUsers: number): boolean {
  return scoredUsers > growthLevelConfig().gateMinUsers;
}

/** Map percentile [0,100] to level 1–5 using fixed 20-point bands. */
export function levelFromPercentile(percentile: number): {
  level: 1 | 2 | 3 | 4 | 5;
  levelName: string;
} {
  const cfg = growthLevelConfig();
  const p = Math.max(0, Math.min(100, Math.floor(percentile)));
  const level = (
    p < 20 ? 1 : p < 40 ? 2 : p < 60 ? 3 : p < 80 ? 4 : 5
  ) as 1 | 2 | 3 | 4 | 5;
  return { level, levelName: cfg.levelNames[level - 1]! };
}

export function canGenerateReflink(percentile: number): boolean {
  return percentile >= growthLevelConfig().reflinkPercentile;
}

export function canEarnReferralRewards(percentile: number): boolean {
  return percentile >= growthLevelConfig().rewardPercentile;
}
