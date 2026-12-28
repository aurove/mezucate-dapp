import "server-only";

import { and, eq, lte } from "drizzle-orm";
import { db, faucetClaims, googleWalletLinks } from "@/lib/db";
import { storageAddressKey } from "./addresses";

export async function getGoogleLinkByWallet(wallet: string) {
  const address = storageAddressKey(wallet);
  const rows = await db
    .select()
    .from(googleWalletLinks)
    .where(eq(googleWalletLinks.walletAddress, address))
    .limit(1);
  return rows[0] ?? null;
}

export async function getGoogleLinkByUser(userId: string) {
  const rows = await db
    .select()
    .from(googleWalletLinks)
    .where(eq(googleWalletLinks.userId, userId))
    .limit(1);
  return rows[0] ?? null;
}

export async function upsertGoogleWalletLink(input: {
  userId: string;
  email: string;
  walletAddress: string;
}) {
  const walletAddress = storageAddressKey(input.walletAddress);
  const email = input.email.trim().toLowerCase();
  const now = new Date();

  const [row] = await db
    .insert(googleWalletLinks)
    .values({
      userId: input.userId,
      email,
      walletAddress,
      linkedAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: googleWalletLinks.userId,
      set: {
        email,
        walletAddress,
        updatedAt: now,
      },
    })
    .returning();

  return row;
}

export async function deleteGoogleWalletLink(userId: string) {
  await db
    .delete(googleWalletLinks)
    .where(eq(googleWalletLinks.userId, userId));
}

export async function getFaucetClaim(userId: string) {
  const rows = await db
    .select()
    .from(faucetClaims)
    .where(eq(faucetClaims.userId, userId))
    .limit(1);
  return rows[0] ?? null;
}

export async function reserveFaucetClaim(input: {
  userId: string;
  walletAddress: string;
  now: Date;
  nextEligibleAt: Date;
}) {
  const walletAddress = storageAddressKey(input.walletAddress);
  const [inserted] = await db
    .insert(faucetClaims)
    .values({
      userId: input.userId,
      walletAddress,
      lastClaimAt: input.now,
      nextEligibleAt: input.nextEligibleAt,
      txHash: null,
    })
    .onConflictDoNothing()
    .returning();
  if (inserted) {
    return { reserved: true as const, claim: inserted };
  }

  const [updated] = await db
    .update(faucetClaims)
    .set({
      walletAddress,
      lastClaimAt: input.now,
      nextEligibleAt: input.nextEligibleAt,
      txHash: null,
    })
    .where(
      and(
        eq(faucetClaims.userId, input.userId),
        lte(faucetClaims.nextEligibleAt, input.now),
      ),
    )
    .returning();
  if (updated) {
    return { reserved: true as const, claim: updated };
  }

  const existing = await getFaucetClaim(input.userId);
  if (!existing) {
    throw new Error("Failed to reserve faucet cooldown");
  }
  return { reserved: false as const, claim: existing };
}

export async function recordFaucetTx(userId: string, txHash: string) {
  await db
    .update(faucetClaims)
    .set({ txHash })
    .where(eq(faucetClaims.userId, userId));
}

export async function releaseFaucetClaim(userId: string, previous: {
  walletAddress: string;
  lastClaimAt: Date;
  nextEligibleAt: Date;
  txHash: string | null;
} | null) {
  if (!previous) {
    await db.delete(faucetClaims).where(eq(faucetClaims.userId, userId));
    return;
  }
  await db
    .update(faucetClaims)
    .set({
      walletAddress: previous.walletAddress,
      lastClaimAt: previous.lastClaimAt,
      nextEligibleAt: previous.nextEligibleAt,
      txHash: previous.txHash,
    })
    .where(eq(faucetClaims.userId, userId));
}
