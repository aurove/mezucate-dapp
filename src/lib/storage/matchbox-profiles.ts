import "server-only";

import { eq, sql } from "drizzle-orm";
import {
  db,
  isDatabaseConfigured,
  matchboxProfiles,
  type MatchboxProfileRow,
} from "@/lib/db";
import type { MatchboxUser } from "@/lib/auth/types";
import { storageAddressKey } from "./addresses";

export type UpsertMatchboxProfileInput = {
  user: MatchboxUser;
};

/**
 * Persist Matchbox claims keyed by wallet_address.
 * No-ops (returns null) when DATABASE_URL is unset or wallet is missing.
 */
export async function upsertMatchboxProfile(
  input: UpsertMatchboxProfileInput,
): Promise<MatchboxProfileRow | null> {
  if (!isDatabaseConfigured()) return null;
  const wallet = input.user.walletAddress?.trim();
  if (!wallet) return null;

  const walletAddress = storageAddressKey(wallet);
  const discordJoinedAt = input.user.discordJoinedAt
    ? new Date(input.user.discordJoinedAt)
    : null;
  const joinedAtValid =
    discordJoinedAt && !Number.isNaN(discordJoinedAt.getTime())
      ? discordJoinedAt
      : null;

  const [row] = await db
    .insert(matchboxProfiles)
    .values({
      walletAddress,
      matchboxSub: input.user.sub,
      walletNetwork: input.user.walletNetwork,
      discordId: input.user.discordId,
      discordJoinedAt: joinedAtValid,
      discordUsername: input.user.discordUsername,
      discordDisplayName: input.user.discordDisplayName,
      discordAvatarUrl: input.user.discordAvatarUrl,
      updatedAt: sql`now()`,
    })
    .onConflictDoUpdate({
      target: matchboxProfiles.walletAddress,
      set: {
        matchboxSub: input.user.sub,
        walletNetwork: input.user.walletNetwork,
        discordId: input.user.discordId,
        discordJoinedAt: joinedAtValid,
        discordUsername: input.user.discordUsername,
        discordDisplayName: input.user.discordDisplayName,
        discordAvatarUrl: input.user.discordAvatarUrl,
        updatedAt: sql`now()`,
      },
    })
    .returning();

  return row ?? null;
}

export async function getMatchboxProfileByWallet(
  walletAddress: string,
): Promise<MatchboxProfileRow | null> {
  if (!isDatabaseConfigured()) return null;
  const key = storageAddressKey(walletAddress);
  const [row] = await db
    .select()
    .from(matchboxProfiles)
    .where(eq(matchboxProfiles.walletAddress, key))
    .limit(1);
  return row ?? null;
}
