import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { getAddress, type Address, type Hex } from "viem";
import {
  allocationLeaves,
  allocationRounds,
  db,
  isDatabaseConfigured,
} from "@/lib/db";
import { storageAddressKey } from "@/lib/storage/addresses";

export type MerkleLeafDto = {
  index: number;
  account: string;
  amount: string;
  proof: Hex[];
};

export type MerkleRoundDto = {
  id: string;
  chainId: number;
  campaign: string;
  roundId: string;
  epoch: number | null;
  root: string;
  total: string;
  txHash: string | null;
  createdAt: string;
};

export function isMerkleStorageConfigured(): boolean {
  return isDatabaseConfigured();
}

export async function upsertAllocationRound(input: {
  chainId: number;
  campaign: Address;
  roundId: string;
  epoch?: number | null;
  root: Hex;
  total: string;
  txHash?: string | null;
  treeDump?: unknown;
  leaves: Array<{
    index: number;
    account: Address;
    amount: string;
    proof: Hex[];
  }>;
}): Promise<MerkleRoundDto> {
  if (!isDatabaseConfigured()) {
    throw new Error("DATABASE_URL is not configured");
  }

  const campaign = storageAddressKey(input.campaign);

  const inserted = await db
    .insert(allocationRounds)
    .values({
      chainId: input.chainId,
      campaign,
      roundId: input.roundId,
      epoch: input.epoch ?? null,
      root: input.root.toLowerCase(),
      total: input.total,
      txHash: input.txHash?.toLowerCase() ?? null,
      treeDump: input.treeDump ?? null,
    })
    .onConflictDoUpdate({
      target: [
        allocationRounds.chainId,
        allocationRounds.campaign,
        allocationRounds.roundId,
      ],
      set: {
        root: input.root.toLowerCase(),
        total: input.total,
        txHash: input.txHash?.toLowerCase() ?? null,
        treeDump: input.treeDump ?? null,
        epoch: input.epoch ?? null,
      },
    })
    .returning();

  const round = inserted[0]!;

  await db
    .delete(allocationLeaves)
    .where(eq(allocationLeaves.roundId, round.id));

  if (input.leaves.length > 0) {
    await db.insert(allocationLeaves).values(
      input.leaves.map((leaf) => ({
        roundId: round.id,
        leafIndex: leaf.index,
        account: storageAddressKey(leaf.account),
        amount: leaf.amount,
        proof: leaf.proof,
      })),
    );
  }

  return {
    id: round.id,
    chainId: round.chainId,
    campaign: round.campaign,
    roundId: String(round.roundId),
    epoch: round.epoch,
    root: round.root,
    total: String(round.total),
    txHash: round.txHash,
    createdAt: round.createdAt.toISOString(),
  };
}

export async function listAllocationRounds(
  chainId: number,
  campaign: Address,
): Promise<MerkleRoundDto[]> {
  if (!isDatabaseConfigured()) return [];
  const rows = await db
    .select()
    .from(allocationRounds)
    .where(
      and(
        eq(allocationRounds.chainId, chainId),
        eq(allocationRounds.campaign, storageAddressKey(campaign)),
      ),
    )
    .orderBy(desc(allocationRounds.createdAt));

  return rows.map((r) => ({
    id: r.id,
    chainId: r.chainId,
    campaign: r.campaign,
    roundId: String(r.roundId),
    epoch: r.epoch,
    root: r.root,
    total: String(r.total),
    txHash: r.txHash,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function getMerkleProofForAccount(input: {
  chainId: number;
  campaign: Address;
  account: Address;
  roundId?: string;
}): Promise<(MerkleLeafDto & { roundId: string; root: string; total: string }) | null> {
  const leaves = await listMerkleLeavesForAccount({
    chainId: input.chainId,
    account: input.account,
    campaign: input.campaign,
    roundId: input.roundId,
  });
  return leaves[0] ?? null;
}

export async function listMerkleLeavesForAccount(input: {
  chainId: number;
  account: Address;
  campaign?: Address;
  roundId?: string;
}): Promise<
  Array<
    MerkleLeafDto & {
      campaign: string;
      roundId: string;
      root: string;
      total: string;
    }
  >
> {
  if (!isDatabaseConfigured()) return [];
  const account = storageAddressKey(input.account);

  const filters = [
    eq(allocationRounds.chainId, input.chainId),
    eq(allocationLeaves.account, account),
  ];
  if (input.campaign) {
    filters.push(
      eq(allocationRounds.campaign, storageAddressKey(input.campaign)),
    );
  }
  if (input.roundId != null) {
    filters.push(eq(allocationRounds.roundId, input.roundId));
  }

  const rows = await db
    .select({
      leafIndex: allocationLeaves.leafIndex,
      account: allocationLeaves.account,
      amount: allocationLeaves.amount,
      proof: allocationLeaves.proof,
      campaign: allocationRounds.campaign,
      roundId: allocationRounds.roundId,
      root: allocationRounds.root,
      total: allocationRounds.total,
      createdAt: allocationRounds.createdAt,
    })
    .from(allocationLeaves)
    .innerJoin(
      allocationRounds,
      eq(allocationLeaves.roundId, allocationRounds.id),
    )
    .where(and(...filters))
    .orderBy(desc(allocationRounds.createdAt));

  return rows.map((r) => ({
    campaign: r.campaign,
    roundId: String(r.roundId),
    root: r.root,
    total: String(r.total),
    index: r.leafIndex,
    account: getAddress(r.account),
    amount: String(r.amount),
    proof: (r.proof as Hex[]) ?? [],
  }));
}
