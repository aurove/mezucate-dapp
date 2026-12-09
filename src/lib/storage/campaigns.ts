import "server-only";

import { and, desc, eq } from "drizzle-orm";
import {
  campaigns,
  contributionProofs,
  db,
  isDatabaseConfigured,
  type CampaignRow,
  type ContributionProofRow,
} from "@/lib/db";
import { storageAddressKey } from "./addresses";

export function requireDatabase() {
  if (!isDatabaseConfigured()) {
    throw new Error(
      "DATABASE_URL is not configured. Set it to enable campaign storage.",
    );
  }
}

export async function getCampaignMeta(
  chainId: number,
  campaign: string,
): Promise<CampaignRow | null> {
  requireDatabase();
  const address = storageAddressKey(campaign);
  const rows = await db
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.chainId, chainId), eq(campaigns.address, address)))
    .limit(1);
  return rows[0] ?? null;
}

export async function upsertCampaignMeta(input: {
  chainId: number;
  address: string;
  creator: string;
  name: string;
  description: string;
  marketKey?: string | null;
  id20?: string | null;
  gauge?: string | null;
  createdTxHash?: string | null;
}): Promise<CampaignRow> {
  requireDatabase();
  const address = storageAddressKey(input.address);
  const creator = storageAddressKey(input.creator);
  const now = new Date();

  const [row] = await db
    .insert(campaigns)
    .values({
      chainId: input.chainId,
      address,
      creator,
      name: input.name.trim(),
      description: input.description.trim(),
      marketKey: input.marketKey ?? null,
      id20: input.id20 ? storageAddressKey(input.id20) : null,
      gauge: input.gauge ? storageAddressKey(input.gauge) : null,
      createdTxHash: input.createdTxHash ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [campaigns.chainId, campaigns.address],
      set: {
        name: input.name.trim(),
        description: input.description.trim(),
        marketKey: input.marketKey ?? null,
        id20: input.id20 ? storageAddressKey(input.id20) : null,
        gauge: input.gauge ? storageAddressKey(input.gauge) : null,
        createdTxHash: input.createdTxHash ?? null,
        updatedAt: now,
        // creator stays the original create-time creator
      },
    })
    .returning();

  return row;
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

  const now = new Date();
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
