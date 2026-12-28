import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import { getAddress, type Address } from "viem";
import {
  db,
  idxCampaignCreated,
  idxCampaignInboundTransfer,
  idxGaugeRewardsClaimed,
  idxMerkleClaimed,
  idxMerkleRoundPublished,
  idxPositionMinted,
  idxYieldAllocated,
  idxYieldClaimed,
  type IdxCampaignCreatedRow,
  type IdxCampaignInboundTransferRow,
  type IdxGaugeRewardsClaimedRow,
  type IdxPositionMintedRow,
  type IdxYieldAllocatedRow,
  type IdxYieldClaimedRow,
} from "@/lib/db";
import { storageAddressKey } from "@/lib/storage/addresses";
import { requireIndexDatabase } from "./cursors";
import type { IndexedEventKey } from "./types";

export type CampaignCreatedIndexRow = {
  chainId: number;
  txHash: string;
  logIndex: number;
  blockNumber: number;
  campaign: Address;
  id20: Address;
  gauge: Address;
  creator: Address;
  maxRecipients: number;
  salt: string;
};

function mapCreated(row: IdxCampaignCreatedRow): CampaignCreatedIndexRow {
  return {
    chainId: row.chainId,
    txHash: row.txHash,
    logIndex: row.logIndex,
    blockNumber: row.blockNumber,
    campaign: getAddress(row.campaign),
    id20: getAddress(row.id20),
    gauge: getAddress(row.gauge),
    creator: getAddress(row.creator),
    maxRecipients: row.maxRecipients,
    salt: row.salt,
  };
}

export async function queryCampaignCreated(input: {
  chainId: number;
  creator?: string;
  id20?: string;
  campaign?: string;
  limit?: number;
}): Promise<CampaignCreatedIndexRow[]> {
  requireIndexDatabase();
  const limit = Math.min(Math.max(input.limit ?? 200, 1), 1000);
  const filters = [eq(idxCampaignCreated.chainId, input.chainId)];
  if (input.creator) {
    filters.push(
      eq(idxCampaignCreated.creator, storageAddressKey(input.creator)),
    );
  }
  if (input.id20) {
    filters.push(eq(idxCampaignCreated.id20, storageAddressKey(input.id20)));
  }
  if (input.campaign) {
    filters.push(
      eq(idxCampaignCreated.campaign, storageAddressKey(input.campaign)),
    );
  }

  const rows = await db
    .select()
    .from(idxCampaignCreated)
    .where(and(...filters))
    .orderBy(desc(idxCampaignCreated.blockNumber))
    .limit(limit);
  return rows.map(mapCreated);
}

export async function queryYieldAllocated(input: {
  chainId: number;
  recipient?: string;
  campaign?: string;
  limit?: number;
}): Promise<IdxYieldAllocatedRow[]> {
  requireIndexDatabase();
  const limit = Math.min(Math.max(input.limit ?? 200, 1), 1000);
  const filters = [eq(idxYieldAllocated.chainId, input.chainId)];
  if (input.recipient) {
    filters.push(
      eq(idxYieldAllocated.recipient, storageAddressKey(input.recipient)),
    );
  }
  if (input.campaign) {
    filters.push(
      eq(idxYieldAllocated.campaign, storageAddressKey(input.campaign)),
    );
  }
  return db
    .select()
    .from(idxYieldAllocated)
    .where(and(...filters))
    .orderBy(desc(idxYieldAllocated.blockNumber))
    .limit(limit);
}

export async function queryPositionMinted(input: {
  chainId: number;
  vault?: string;
  to?: string;
  limit?: number;
}): Promise<IdxPositionMintedRow[]> {
  requireIndexDatabase();
  const limit = Math.min(Math.max(input.limit ?? 200, 1), 1000);
  const filters = [eq(idxPositionMinted.chainId, input.chainId)];
  if (input.vault) {
    filters.push(eq(idxPositionMinted.vault, storageAddressKey(input.vault)));
  }
  if (input.to) {
    filters.push(eq(idxPositionMinted.to, storageAddressKey(input.to)));
  }
  return db
    .select()
    .from(idxPositionMinted)
    .where(and(...filters))
    .orderBy(desc(idxPositionMinted.blockNumber))
    .limit(limit);
}

export async function queryYieldClaimed(input: {
  chainId: number;
  recipient?: string;
  campaign?: string;
  epoch?: number;
  limit?: number;
}): Promise<IdxYieldClaimedRow[]> {
  requireIndexDatabase();
  const limit = Math.min(Math.max(input.limit ?? 200, 1), 1000);
  const filters = [eq(idxYieldClaimed.chainId, input.chainId)];
  if (input.recipient) {
    filters.push(
      eq(idxYieldClaimed.recipient, storageAddressKey(input.recipient)),
    );
  }
  if (input.campaign) {
    filters.push(
      eq(idxYieldClaimed.campaign, storageAddressKey(input.campaign)),
    );
  }
  if (input.epoch != null) {
    filters.push(eq(idxYieldClaimed.epoch, input.epoch));
  }
  return db
    .select()
    .from(idxYieldClaimed)
    .where(and(...filters))
    .orderBy(desc(idxYieldClaimed.blockNumber))
    .limit(limit);
}

export async function queryGaugeRewardsClaimed(input: {
  chainId: number;
  campaign?: string;
  epoch?: number;
  limit?: number;
}): Promise<IdxGaugeRewardsClaimedRow[]> {
  requireIndexDatabase();
  const limit = Math.min(Math.max(input.limit ?? 200, 1), 1000);
  const filters = [eq(idxGaugeRewardsClaimed.chainId, input.chainId)];
  if (input.campaign) {
    filters.push(
      eq(idxGaugeRewardsClaimed.campaign, storageAddressKey(input.campaign)),
    );
  }
  if (input.epoch != null) {
    filters.push(eq(idxGaugeRewardsClaimed.epoch, input.epoch));
  }
  return db
    .select()
    .from(idxGaugeRewardsClaimed)
    .where(and(...filters))
    .orderBy(desc(idxGaugeRewardsClaimed.blockNumber))
    .limit(limit);
}

export async function queryCampaignInboundTransfer(input: {
  chainId: number;
  campaign?: string;
  epoch?: number;
  limit?: number;
}): Promise<IdxCampaignInboundTransferRow[]> {
  requireIndexDatabase();
  const limit = Math.min(Math.max(input.limit ?? 200, 1), 1000);
  const filters = [eq(idxCampaignInboundTransfer.chainId, input.chainId)];
  if (input.campaign) {
    filters.push(
      eq(
        idxCampaignInboundTransfer.campaign,
        storageAddressKey(input.campaign),
      ),
    );
  }
  if (input.epoch != null) {
    filters.push(eq(idxCampaignInboundTransfer.epoch, input.epoch));
  }
  return db
    .select()
    .from(idxCampaignInboundTransfer)
    .where(and(...filters))
    .orderBy(desc(idxCampaignInboundTransfer.blockNumber))
    .limit(limit);
}

export async function queryIndexedEvents(
  eventKey: IndexedEventKey,
  input: {
    chainId: number;
    creator?: string;
    recipient?: string;
    campaign?: string;
    vault?: string;
    to?: string;
    id20?: string;
    epoch?: number;
    limit?: number;
  },
) {
  if (eventKey === "campaign_created") {
    return queryCampaignCreated(input);
  }
  if (eventKey === "yield_allocated") {
    return queryYieldAllocated(input);
  }
  if (eventKey === "yield_claimed") {
    return queryYieldClaimed(input);
  }
  if (eventKey === "gauge_rewards_claimed") {
    return queryGaugeRewardsClaimed(input);
  }
  if (eventKey === "campaign_inbound_transfer") {
    return queryCampaignInboundTransfer(input);
  }
  if (eventKey === "position_minted") {
    return queryPositionMinted(input);
  }
  if (eventKey === "merkle_round_published") {
    requireIndexDatabase();
    const limit = Math.min(input.limit ?? 100, 500);
    const filters = [eq(idxMerkleRoundPublished.chainId, input.chainId)];
    if (input.campaign) {
      filters.push(
        eq(
          idxMerkleRoundPublished.campaign,
          storageAddressKey(input.campaign as Address),
        ),
      );
    }
    return db
      .select()
      .from(idxMerkleRoundPublished)
      .where(and(...filters))
      .orderBy(desc(idxMerkleRoundPublished.blockNumber))
      .limit(limit);
  }
  if (eventKey === "merkle_claimed") {
    requireIndexDatabase();
    const limit = Math.min(input.limit ?? 100, 500);
    const filters = [eq(idxMerkleClaimed.chainId, input.chainId)];
    if (input.campaign) {
      filters.push(
        eq(idxMerkleClaimed.campaign, storageAddressKey(input.campaign as Address)),
      );
    }
    if (input.recipient) {
      filters.push(
        eq(idxMerkleClaimed.account, storageAddressKey(input.recipient as Address)),
      );
    }
    return db
      .select()
      .from(idxMerkleClaimed)
      .where(and(...filters))
      .orderBy(desc(idxMerkleClaimed.blockNumber))
      .limit(limit);
  }
  throw new Error(`Unknown eventKey: ${eventKey}`);
}

/** Distinct campaign addresses that ever allocated to recipient (index-backed). */
export async function listCampaignsAllocatedTo(
  chainId: number,
  recipient: Address,
): Promise<Address[]> {
  requireIndexDatabase();
  const rows = await db
    .selectDistinct({ campaign: idxYieldAllocated.campaign })
    .from(idxYieldAllocated)
    .where(
      and(
        eq(idxYieldAllocated.chainId, chainId),
        eq(idxYieldAllocated.recipient, storageAddressKey(recipient)),
      ),
    );
  return rows.map((r) => getAddress(r.campaign));
}

export async function indexRowCounts(chainId: number) {
  requireIndexDatabase();
  const [
    [created],
    [allocated],
    [claimed],
    [gaugeClaimed],
    [inbound],
    [minted],
    [merklePublished],
    [merkleClaimed],
  ] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(idxCampaignCreated)
      .where(eq(idxCampaignCreated.chainId, chainId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(idxYieldAllocated)
      .where(eq(idxYieldAllocated.chainId, chainId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(idxYieldClaimed)
      .where(eq(idxYieldClaimed.chainId, chainId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(idxGaugeRewardsClaimed)
      .where(eq(idxGaugeRewardsClaimed.chainId, chainId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(idxCampaignInboundTransfer)
      .where(eq(idxCampaignInboundTransfer.chainId, chainId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(idxPositionMinted)
      .where(eq(idxPositionMinted.chainId, chainId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(idxMerkleRoundPublished)
      .where(eq(idxMerkleRoundPublished.chainId, chainId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(idxMerkleClaimed)
      .where(eq(idxMerkleClaimed.chainId, chainId)),
  ]);
  return {
    campaign_created: created?.count ?? 0,
    yield_allocated: allocated?.count ?? 0,
    yield_claimed: claimed?.count ?? 0,
    gauge_rewards_claimed: gaugeClaimed?.count ?? 0,
    campaign_inbound_transfer: inbound?.count ?? 0,
    position_minted: minted?.count ?? 0,
    merkle_round_published: merklePublished?.count ?? 0,
    merkle_claimed: merkleClaimed?.count ?? 0,
  };
}
