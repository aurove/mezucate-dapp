/**
 * Mezo Discord membership rules for contribution proof submission.
 * Join date comes from Matchbox (`discord:membership` → `discord_joined_at`).
 */

export const PROOF_DISCORD_MIN_MEMBERSHIP_DAYS = 30;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type ProofDiscordGateReason =
  | "ok"
  | "link_matchbox"
  | "wallet_mismatch"
  | "missing_discord_id"
  | "missing_join_date"
  | "membership_too_new";

export type ProofDiscordGateResult = {
  ok: boolean;
  reason: ProofDiscordGateReason;
  /** Whole days since Mezo Discord join; null when unknown. */
  membershipDays: number | null;
  requiredDays: number;
};

/** Whole calendar days since `joinedAt` (floor). Null when date is missing/invalid. */
export function mezoDiscordMembershipDays(
  joinedAt: Date | string | null | undefined,
  nowMs: number,
): number | null {
  if (joinedAt == null || joinedAt === "") return null;
  const t =
    typeof joinedAt === "string"
      ? Date.parse(joinedAt)
      : joinedAt.getTime();
  if (!Number.isFinite(t)) return null;
  if (t > nowMs) return 0;
  return Math.floor((nowMs - t) / MS_PER_DAY);
}

/**
 * Pure eligibility check from Matchbox Discord fields.
 * Server looks up `matchbox_profiles` by the signing wallet; UI uses the session.
 */
export function evaluateProofDiscordEligibility(input: {
  discordId?: string | null;
  discordJoinedAt?: Date | string | null;
  /** When set, Matchbox wallet must equal the connected / signing wallet. */
  matchboxWallet?: string | null;
  contributorWallet?: string | null;
  nowMs?: number;
  minDays?: number;
}): ProofDiscordGateResult {
  const requiredDays = input.minDays ?? PROOF_DISCORD_MIN_MEMBERSHIP_DAYS;
  const nowMs = input.nowMs ?? null;

  if (input.contributorWallet) {
    const mb = input.matchboxWallet?.trim();
    if (!mb) {
      return {
        ok: false,
        reason: "link_matchbox",
        membershipDays: null,
        requiredDays,
      };
    }
    if (mb.toLowerCase() !== input.contributorWallet.toLowerCase()) {
      return {
        ok: false,
        reason: "wallet_mismatch",
        membershipDays: null,
        requiredDays,
      };
    }
  } else if (!input.discordId && input.discordJoinedAt == null) {
    // No contributor context and no Discord fields → treat as unlinked.
    return {
      ok: false,
      reason: "link_matchbox",
      membershipDays: null,
      requiredDays,
    };
  }

  if (!input.discordId?.trim()) {
    return {
      ok: false,
      reason: "missing_discord_id",
      membershipDays: null,
      requiredDays,
    };
  }

  const membershipDays =
    nowMs == null
      ? null
      : mezoDiscordMembershipDays(input.discordJoinedAt, nowMs);
  if (membershipDays == null) {
    return {
      ok: false,
      reason: "missing_join_date",
      membershipDays: null,
      requiredDays,
    };
  }
  if (membershipDays < requiredDays) {
    return {
      ok: false,
      reason: "membership_too_new",
      membershipDays,
      requiredDays,
    };
  }

  return {
    ok: true,
    reason: "ok",
    membershipDays,
    requiredDays,
  };
}

export function proofDiscordGateMessage(
  result: ProofDiscordGateResult,
): string {
  switch (result.reason) {
    case "ok":
      return "Eligible to submit proofs";
    case "link_matchbox":
      return "Link Matchbox with Mezo Discord membership in Settings to submit proofs";
    case "wallet_mismatch":
      return "Connect the wallet linked to your Matchbox profile to submit proofs";
    case "missing_discord_id":
      return "Matchbox did not return a Discord ID — re-link with discord:id and join the Mezo Discord";
    case "missing_join_date":
      return "Mezo Discord join date is missing — re-link Matchbox with discord:membership";
    case "membership_too_new":
      return `Mezo Discord membership must be at least ${result.requiredDays} days (yours: ${result.membershipDays ?? 0})`;
    default:
      return "Not eligible to submit proofs";
  }
}
