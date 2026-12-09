import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Off-chain campaign metadata (name/description are not stored on Campaign clones).
 * Primary key is (chain_id, address) so the same factory deploy can exist per network.
 */
export const campaigns = pgTable(
  "campaigns",
  {
    chainId: integer("chain_id").notNull(),
    address: text("address").notNull(),
    creator: text("creator").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    marketKey: text("market_key"),
    id20: text("id20"),
    gauge: text("gauge"),
    createdTxHash: text("created_tx_hash"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [
    primaryKey({ columns: [table.chainId, table.address] }),
    index("campaigns_creator_idx").on(table.creator),
    check(
      "campaigns_address_lowercase",
      sql`${table.address} = lower(${table.address})`,
    ),
    check(
      "campaigns_creator_lowercase",
      sql`${table.creator} = lower(${table.creator})`,
    ),
  ],
);

/**
 * Weekly contribution proofs. Epoch matches Id20 RewardsBook:
 * `block.timestamp / 1 weeks` (UTC week buckets from unix epoch).
 * One proof per (chain, campaign, contributor, epoch).
 */
export const contributionProofs = pgTable(
  "contribution_proofs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    chainId: integer("chain_id").notNull(),
    campaign: text("campaign").notNull(),
    contributor: text("contributor").notNull(),
    epoch: integer("epoch").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    proofUrl: text("proof_url"),
    proofText: text("proof_text"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [
    uniqueIndex("contribution_proofs_once_per_epoch_idx").on(
      table.chainId,
      table.campaign,
      table.contributor,
      table.epoch,
    ),
    index("contribution_proofs_campaign_epoch_idx").on(
      table.chainId,
      table.campaign,
      table.epoch,
    ),
    index("contribution_proofs_contributor_idx").on(table.contributor),
    check(
      "contribution_proofs_campaign_lowercase",
      sql`${table.campaign} = lower(${table.campaign})`,
    ),
    check(
      "contribution_proofs_contributor_lowercase",
      sql`${table.contributor} = lower(${table.contributor})`,
    ),
    check("contribution_proofs_epoch_nonneg", sql`${table.epoch} >= 0`),
  ],
);

export type CampaignRow = typeof campaigns.$inferSelect;
export type NewCampaignRow = typeof campaigns.$inferInsert;
export type ContributionProofRow = typeof contributionProofs.$inferSelect;
export type NewContributionProofRow = typeof contributionProofs.$inferInsert;
