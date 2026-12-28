import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/** Latest block time synchronized by the server before database writes. */
export const blockchainClock = pgTable("mezucate_blockchain_clock", {
  id: integer("id").primaryKey(),
  chainId: integer("chain_id").notNull(),
  blockNumber: bigint("block_number", { mode: "number" }).notNull(),
  blockTimestamp: timestamp("block_timestamp", { withTimezone: true }).notNull(),
});

/**
 * Off-chain campaign metadata (name/description are not on-chain).
 * On-chain create facts live in `idx_campaign_created`; this row optionally
 * links via (create_tx_hash, create_log_index) — nullable until indexed,
 * immutable once set (DB trigger).
 */
export const campaigns = pgTable(
  "campaigns",
  {
    chainId: integer("chain_id").notNull(),
    address: text("address").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    /** Optional UI hint; prefer deriving from linked create.id20 when present. */
    marketKey: text("market_key"),
    createTxHash: text("create_tx_hash"),
    createLogIndex: integer("create_log_index"),
    /** Display-cache funds from last on-chain refresh (not payout authority). */
    totalPrincipal: numeric("total_principal"),
    allocatedYield: numeric("allocated_yield"),
    unallocatedYield: numeric("unallocated_yield"),
    accruedYield: numeric("accrued_yield"),
    registry: text("registry"),
    id20Symbol: text("id20_symbol"),
    id20Decimals: integer("id20_decimals"),
    fundsUpdatedAt: timestamp("funds_updated_at", { withTimezone: true }),
    /** Successor campaign after a legacy → Merkle migration. */
    migratedTo: text("migrated_to"),
    /** Origin campaign when this row is the Merkle replacement. */
    migratedFrom: text("migrated_from"),
    /** Public notice shown on a migrated campaign. */
    migrationNotice: text("migration_notice"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    primaryKey({ columns: [table.chainId, table.address] }),
    check(
      "campaigns_address_lowercase",
      sql`${table.address} = lower(${table.address})`,
    ),
    check(
      "campaigns_migrated_to_lowercase",
      sql`${table.migratedTo} is null or ${table.migratedTo} = lower(${table.migratedTo})`,
    ),
    check(
      "campaigns_migrated_from_lowercase",
      sql`${table.migratedFrom} is null or ${table.migratedFrom} = lower(${table.migratedFrom})`,
    ),
    check(
      "campaigns_migrated_to_not_self",
      sql`${table.migratedTo} is null or ${table.migratedTo} <> ${table.address}`,
    ),
    check(
      "campaigns_migrated_from_not_self",
      sql`${table.migratedFrom} is null or ${table.migratedFrom} <> ${table.address}`,
    ),
    check(
      "campaigns_create_link_null_pair",
      sql`(
        (${table.createTxHash} is null and ${table.createLogIndex} is null)
        or (${table.createTxHash} is not null and ${table.createLogIndex} is not null)
      )`,
    ),
    check(
      "campaigns_registry_lowercase",
      sql`${table.registry} is null or ${table.registry} = lower(${table.registry})`,
    ),
    check(
      "campaigns_id20_decimals_range",
      sql`${table.id20Decimals} is null or (${table.id20Decimals} >= 0 and ${table.id20Decimals} <= 36)`,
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
      .default(sql`public.mezucate_blockchain_now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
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

/**
 * Contiguous scan tip per indexed interest.
 * Storage-optimized vs range lists: one row advances tipward; new sessions only
 * scan cursor_block+1 → latest. See docs/event-index.md (auth model #1).
 */
export const scanCursors = pgTable(
  "scan_cursors",
  {
    chainId: integer("chain_id").notNull(),
    eventKey: text("event_key").notNull(),
    sourceAddress: text("source_address").notNull(),
    fromBlock: bigint("from_block", { mode: "number" }).notNull(),
    cursorBlock: bigint("cursor_block", { mode: "number" }).notNull(),
    cursorBlockHash: text("cursor_block_hash"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    primaryKey({
      columns: [table.chainId, table.eventKey, table.sourceAddress],
    }),
    check(
      "scan_cursors_source_lowercase",
      sql`${table.sourceAddress} = lower(${table.sourceAddress})`,
    ),
    check(
      "scan_cursors_cursor_gte_from_minus_one",
      sql`${table.cursorBlock} >= ${table.fromBlock} - 1`,
    ),
  ],
);

/** Wide projection: CampaignFactory.CampaignCreated */
export const idxCampaignCreated = pgTable(
  "idx_campaign_created",
  {
    chainId: integer("chain_id").notNull(),
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    blockNumber: bigint("block_number", { mode: "number" }).notNull(),
    campaign: text("campaign").notNull(),
    id20: text("id20").notNull(),
    gauge: text("gauge").notNull(),
    creator: text("creator").notNull(),
    maxRecipients: integer("max_recipients").notNull(),
    salt: text("salt").notNull(),
    indexedAt: timestamp("indexed_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    primaryKey({ columns: [table.chainId, table.txHash, table.logIndex] }),
    uniqueIndex("idx_campaign_created_campaign_uidx").on(
      table.chainId,
      table.campaign,
    ),
    index("idx_campaign_created_creator_idx").on(table.chainId, table.creator),
    index("idx_campaign_created_id20_idx").on(table.chainId, table.id20),
    index("idx_campaign_created_block_idx").on(table.chainId, table.blockNumber),
    check(
      "idx_campaign_created_campaign_lowercase",
      sql`${table.campaign} = lower(${table.campaign})`,
    ),
    check(
      "idx_campaign_created_id20_lowercase",
      sql`${table.id20} = lower(${table.id20})`,
    ),
    check(
      "idx_campaign_created_gauge_lowercase",
      sql`${table.gauge} = lower(${table.gauge})`,
    ),
    check(
      "idx_campaign_created_creator_lowercase",
      sql`${table.creator} = lower(${table.creator})`,
    ),
  ],
);

/** Wide projection: Campaign.YieldAllocated (source = campaign clone) */
export const idxYieldAllocated = pgTable(
  "idx_yield_allocated",
  {
    chainId: integer("chain_id").notNull(),
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    blockNumber: bigint("block_number", { mode: "number" }).notNull(),
    campaign: text("campaign").notNull(),
    recipient: text("recipient").notNull(),
    amount: numeric("amount").notNull(),
    indexedAt: timestamp("indexed_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    primaryKey({ columns: [table.chainId, table.txHash, table.logIndex] }),
    index("idx_yield_allocated_recipient_idx").on(
      table.chainId,
      table.recipient,
    ),
    index("idx_yield_allocated_campaign_idx").on(
      table.chainId,
      table.campaign,
    ),
    index("idx_yield_allocated_block_idx").on(table.chainId, table.blockNumber),
    check(
      "idx_yield_allocated_campaign_lowercase",
      sql`${table.campaign} = lower(${table.campaign})`,
    ),
    check(
      "idx_yield_allocated_recipient_lowercase",
      sql`${table.recipient} = lower(${table.recipient})`,
    ),
  ],
);

/** Wide projection: PositionRegistry.PositionMinted */
export const idxPositionMinted = pgTable(
  "idx_position_minted",
  {
    chainId: integer("chain_id").notNull(),
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    blockNumber: bigint("block_number", { mode: "number" }).notNull(),
    registry: text("registry").notNull(),
    vault: text("vault").notNull(),
    to: text("to").notNull(),
    tokenId: numeric("token_id").notNull(),
    amount: numeric("amount").notNull(),
    indexedAt: timestamp("indexed_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    primaryKey({ columns: [table.chainId, table.txHash, table.logIndex] }),
    index("idx_position_minted_vault_to_idx").on(
      table.chainId,
      table.vault,
      table.to,
    ),
    index("idx_position_minted_to_idx").on(table.chainId, table.to),
    index("idx_position_minted_block_idx").on(table.chainId, table.blockNumber),
    check(
      "idx_position_minted_registry_lowercase",
      sql`${table.registry} = lower(${table.registry})`,
    ),
    check(
      "idx_position_minted_vault_lowercase",
      sql`${table.vault} = lower(${table.vault})`,
    ),
    check(
      "idx_position_minted_to_lowercase",
      sql`${table.to} = lower(${table.to})`,
    ),
  ],
);

/** Supabase Google account linked to one wallet. One Gmail, one wallet. */
export const googleWalletLinks = pgTable(
  "google_wallet_links",
  {
    userId: uuid("user_id").primaryKey(),
    email: text("email").notNull(),
    walletAddress: text("wallet_address").notNull(),
    linkedAt: timestamp("linked_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    uniqueIndex("google_wallet_links_wallet_uidx").on(table.walletAddress),
    uniqueIndex("google_wallet_links_email_uidx").on(table.email),
    check(
      "google_wallet_links_wallet_lowercase",
      sql`${table.walletAddress} = lower(${table.walletAddress})`,
    ),
    check(
      "google_wallet_links_email_lowercase",
      sql`${table.email} = lower(${table.email})`,
    ),
  ],
);

/** Per Google-account faucet cooldown. */
export const faucetClaims = pgTable(
  "faucet_claims",
  {
    userId: uuid("user_id").primaryKey(),
    walletAddress: text("wallet_address").notNull(),
    lastClaimAt: timestamp("last_claim_at", { withTimezone: true }).notNull(),
    nextEligibleAt: timestamp("next_eligible_at", {
      withTimezone: true,
    }).notNull(),
    txHash: text("tx_hash"),
  },
  (table) => [
    check(
      "faucet_claims_wallet_lowercase",
      sql`${table.walletAddress} = lower(${table.walletAddress})`,
    ),
  ],
);

/**
 * Optional Matchbox-linked profile. Primary key is wallet_address (lowercase).
 * Written on Matchbox OAuth callback when the user links from Settings.
 */
export const matchboxProfiles = pgTable(
  "matchbox_profiles",
  {
    walletAddress: text("wallet_address").notNull(),
    matchboxSub: text("matchbox_sub").notNull(),
    walletNetwork: text("wallet_network"),
    discordId: text("discord_id"),
    discordJoinedAt: timestamp("discord_joined_at", { withTimezone: true }),
    discordUsername: text("discord_username"),
    discordDisplayName: text("discord_display_name"),
    discordAvatarUrl: text("discord_avatar_url"),
    linkedAt: timestamp("linked_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    primaryKey({ columns: [table.walletAddress] }),
    uniqueIndex("matchbox_profiles_sub_uidx").on(table.matchboxSub),
    index("matchbox_profiles_discord_id_idx").on(table.discordId),
    check(
      "matchbox_profiles_wallet_lowercase",
      sql`${table.walletAddress} = lower(${table.walletAddress})`,
    ),
  ],
);

/**
 * Special Growth Campaign config. Links an on-chain avMEZOm Campaign whose
 * whitelisted creator allocates referral rewards via allocateRewards.
 */
export const growthCampaigns = pgTable(
  "growth_campaigns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    chainId: integer("chain_id").notNull(),
    campaignAddress: text("campaign_address").notNull(),
    creatorWallet: text("creator_wallet").notNull(),
    marketKey: text("market_key").notNull().default("avMEZOm"),
    name: text("name").notNull().default("Mezucate Growth Campaign"),
    status: text("status").notNull().default("active"),
    discordMinDays: integer("discord_min_days").notNull().default(30),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    uniqueIndex("growth_campaigns_chain_campaign_uidx").on(
      table.chainId,
      table.campaignAddress,
    ),
    index("growth_campaigns_creator_idx").on(
      table.chainId,
      table.creatorWallet,
    ),
    check(
      "growth_campaigns_campaign_lowercase",
      sql`${table.campaignAddress} = lower(${table.campaignAddress})`,
    ),
    check(
      "growth_campaigns_creator_lowercase",
      sql`${table.creatorWallet} = lower(${table.creatorWallet})`,
    ),
    check(
      "growth_campaigns_status_check",
      sql`${table.status} in ('draft', 'active', 'paused', 'ended')`,
    ),
    check(
      "growth_campaigns_discord_min_days_pos",
      sql`${table.discordMinDays} >= 1`,
    ),
  ],
);

export const referralCodes = pgTable(
  "referral_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    growthCampaignId: uuid("growth_campaign_id")
      .notNull()
      .references(() => growthCampaigns.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    referrer: text("referrer").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    uniqueIndex("referral_codes_code_uidx").on(table.code),
    uniqueIndex("referral_codes_campaign_referrer_uidx").on(
      table.growthCampaignId,
      table.referrer,
    ),
    index("referral_codes_referrer_idx").on(table.referrer),
    check(
      "referral_codes_referrer_lowercase",
      sql`${table.referrer} = lower(${table.referrer})`,
    ),
  ],
);

export const referrals = pgTable(
  "referrals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    growthCampaignId: uuid("growth_campaign_id")
      .notNull()
      .references(() => growthCampaigns.id, { onDelete: "cascade" }),
    referrer: text("referrer").notNull(),
    referred: text("referred").notNull(),
    referralCode: text("referral_code").notNull(),
    status: text("status").notNull().default("verified"),
    attributedAt: timestamp("attributed_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    uniqueIndex("referrals_campaign_referred_uidx").on(
      table.growthCampaignId,
      table.referred,
    ),
    index("referrals_campaign_referrer_idx").on(
      table.growthCampaignId,
      table.referrer,
    ),
    index("referrals_referred_idx").on(table.referred),
    check(
      "referrals_referrer_lowercase",
      sql`${table.referrer} = lower(${table.referrer})`,
    ),
    check(
      "referrals_referred_lowercase",
      sql`${table.referred} = lower(${table.referred})`,
    ),
    check(
      "referrals_no_self",
      sql`${table.referrer} <> ${table.referred}`,
    ),
    check(
      "referrals_status_check",
      sql`${table.status} in ('pending', 'verified', 'rejected')`,
    ),
  ],
);

/** Wide projection: Campaign.YieldClaimed (source = campaign clone) */
export const idxYieldClaimed = pgTable(
  "idx_yield_claimed",
  {
    chainId: integer("chain_id").notNull(),
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    blockNumber: bigint("block_number", { mode: "number" }).notNull(),
    blockTimestamp: bigint("block_timestamp", { mode: "number" }).notNull(),
    epoch: integer("epoch").notNull(),
    campaign: text("campaign").notNull(),
    recipient: text("recipient").notNull(),
    amount: numeric("amount").notNull(),
    indexedAt: timestamp("indexed_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    primaryKey({ columns: [table.chainId, table.txHash, table.logIndex] }),
    index("idx_yield_claimed_recipient_epoch_idx").on(
      table.chainId,
      table.recipient,
      table.epoch,
    ),
    index("idx_yield_claimed_campaign_idx").on(
      table.chainId,
      table.campaign,
    ),
    index("idx_yield_claimed_epoch_idx").on(table.chainId, table.epoch),
    index("idx_yield_claimed_block_idx").on(table.chainId, table.blockNumber),
    check(
      "idx_yield_claimed_campaign_lowercase",
      sql`${table.campaign} = lower(${table.campaign})`,
    ),
    check(
      "idx_yield_claimed_recipient_lowercase",
      sql`${table.recipient} = lower(${table.recipient})`,
    ),
    check("idx_yield_claimed_epoch_nonneg", sql`${table.epoch} >= 0`),
  ],
);

/** Wide projection: Campaign.GaugeRewardsClaimed (source = campaign clone) */
export const idxGaugeRewardsClaimed = pgTable(
  "idx_gauge_rewards_claimed",
  {
    chainId: integer("chain_id").notNull(),
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    blockNumber: bigint("block_number", { mode: "number" }).notNull(),
    blockTimestamp: bigint("block_timestamp", { mode: "number" }).notNull(),
    epoch: integer("epoch").notNull(),
    campaign: text("campaign").notNull(),
    caller: text("caller").notNull(),
    claimed: numeric("claimed").notNull(),
    unallocatedYield: numeric("unallocated_yield").notNull(),
    indexedAt: timestamp("indexed_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    primaryKey({ columns: [table.chainId, table.txHash, table.logIndex] }),
    index("idx_gauge_rewards_claimed_campaign_epoch_idx").on(
      table.chainId,
      table.campaign,
      table.epoch,
    ),
    index("idx_gauge_rewards_claimed_epoch_idx").on(table.chainId, table.epoch),
    index("idx_gauge_rewards_claimed_block_idx").on(
      table.chainId,
      table.blockNumber,
    ),
    check(
      "idx_gauge_rewards_claimed_campaign_lowercase",
      sql`${table.campaign} = lower(${table.campaign})`,
    ),
    check(
      "idx_gauge_rewards_claimed_caller_lowercase",
      sql`${table.caller} = lower(${table.caller})`,
    ),
    check("idx_gauge_rewards_claimed_epoch_nonneg", sql`${table.epoch} >= 0`),
  ],
);

/**
 * Id20 Transfer → campaign. Donate rows are those whose tx is not also a
 * PositionMinted (vault=campaign) or GaugeRewardsClaimed for that campaign.
 */
export const idxCampaignInboundTransfer = pgTable(
  "idx_campaign_inbound_transfer",
  {
    chainId: integer("chain_id").notNull(),
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    blockNumber: bigint("block_number", { mode: "number" }).notNull(),
    blockTimestamp: bigint("block_timestamp", { mode: "number" }).notNull(),
    epoch: integer("epoch").notNull(),
    campaign: text("campaign").notNull(),
    fromWallet: text("from_wallet").notNull(),
    amount: numeric("amount").notNull(),
    token: text("token").notNull(),
    indexedAt: timestamp("indexed_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    primaryKey({ columns: [table.chainId, table.txHash, table.logIndex] }),
    index("idx_campaign_inbound_transfer_campaign_epoch_idx").on(
      table.chainId,
      table.campaign,
      table.epoch,
    ),
    index("idx_campaign_inbound_transfer_epoch_idx").on(
      table.chainId,
      table.epoch,
    ),
    index("idx_campaign_inbound_transfer_block_idx").on(
      table.chainId,
      table.blockNumber,
    ),
    check(
      "idx_campaign_inbound_transfer_campaign_lowercase",
      sql`${table.campaign} = lower(${table.campaign})`,
    ),
    check(
      "idx_campaign_inbound_transfer_from_lowercase",
      sql`${table.fromWallet} = lower(${table.fromWallet})`,
    ),
    check(
      "idx_campaign_inbound_transfer_token_lowercase",
      sql`${table.token} = lower(${table.token})`,
    ),
    check(
      "idx_campaign_inbound_transfer_epoch_nonneg",
      sql`${table.epoch} >= 0`,
    ),
  ],
);

/** Materialized lifetime activity ranks for Growth referral gates. */
export const growthActivityRanks = pgTable(
  "growth_activity_ranks",
  {
    chainId: integer("chain_id").notNull(),
    wallet: text("wallet").notNull(),
    lifetimeScore: numeric("lifetime_score").notNull(),
    percentile: integer("percentile").notNull(),
    level: integer("level").notNull(),
    levelName: text("level_name").notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    primaryKey({ columns: [table.chainId, table.wallet] }),
    index("growth_activity_ranks_level_idx").on(table.chainId, table.level),
    index("growth_activity_ranks_percentile_idx").on(
      table.chainId,
      table.percentile,
    ),
    check(
      "growth_activity_ranks_wallet_lowercase",
      sql`${table.wallet} = lower(${table.wallet})`,
    ),
    check(
      "growth_activity_ranks_percentile_range",
      sql`${table.percentile} >= 0 and ${table.percentile} <= 100`,
    ),
    check(
      "growth_activity_ranks_level_range",
      sql`${table.level} >= 1 and ${table.level} <= 5`,
    ),
  ],
);

export type CampaignRow = typeof campaigns.$inferSelect;
export type NewCampaignRow = typeof campaigns.$inferInsert;
export type ContributionProofRow = typeof contributionProofs.$inferSelect;
export type NewContributionProofRow = typeof contributionProofs.$inferInsert;
export type ScanCursorRow = typeof scanCursors.$inferSelect;
export type IdxCampaignCreatedRow = typeof idxCampaignCreated.$inferSelect;
export type IdxYieldAllocatedRow = typeof idxYieldAllocated.$inferSelect;
export type IdxPositionMintedRow = typeof idxPositionMinted.$inferSelect;
export type GoogleWalletLinkRow = typeof googleWalletLinks.$inferSelect;
export type FaucetClaimRow = typeof faucetClaims.$inferSelect;
export type MatchboxProfileRow = typeof matchboxProfiles.$inferSelect;
export type NewMatchboxProfileRow = typeof matchboxProfiles.$inferInsert;
export type GrowthCampaignRow = typeof growthCampaigns.$inferSelect;
export type NewGrowthCampaignRow = typeof growthCampaigns.$inferInsert;
export type ReferralCodeRow = typeof referralCodes.$inferSelect;
export type ReferralRow = typeof referrals.$inferSelect;
export type IdxYieldClaimedRow = typeof idxYieldClaimed.$inferSelect;
export type IdxGaugeRewardsClaimedRow =
  typeof idxGaugeRewardsClaimed.$inferSelect;
export type IdxCampaignInboundTransferRow =
  typeof idxCampaignInboundTransfer.$inferSelect;
export type GrowthActivityRankRow = typeof growthActivityRanks.$inferSelect;

/** Off-chain Merkle round published via Campaign.publishMerkleRound. */
export const allocationRounds = pgTable(
  "allocation_rounds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    chainId: integer("chain_id").notNull(),
    campaign: text("campaign").notNull(),
    roundId: numeric("round_id").notNull(),
    epoch: integer("epoch"),
    root: text("root").notNull(),
    total: numeric("total").notNull(),
    txHash: text("tx_hash"),
    treeDump: jsonb("tree_dump"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    uniqueIndex("allocation_rounds_campaign_round_uidx").on(
      table.chainId,
      table.campaign,
      table.roundId,
    ),
    index("allocation_rounds_campaign_idx").on(table.chainId, table.campaign),
    check(
      "allocation_rounds_campaign_lowercase",
      sql`${table.campaign} = lower(${table.campaign})`,
    ),
    check(
      "allocation_rounds_epoch_nonneg",
      sql`${table.epoch} is null or ${table.epoch} >= 0`,
    ),
  ],
);

export const allocationLeaves = pgTable(
  "allocation_leaves",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roundId: uuid("round_id")
      .notNull()
      .references(() => allocationRounds.id, { onDelete: "cascade" }),
    leafIndex: integer("leaf_index").notNull(),
    account: text("account").notNull(),
    amount: numeric("amount").notNull(),
    proof: jsonb("proof").notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    uniqueIndex("allocation_leaves_round_index_uidx").on(
      table.roundId,
      table.leafIndex,
    ),
    index("allocation_leaves_account_idx").on(table.account),
    check(
      "allocation_leaves_account_lowercase",
      sql`${table.account} = lower(${table.account})`,
    ),
    check(
      "allocation_leaves_index_nonneg",
      sql`${table.leafIndex} >= 0`,
    ),
  ],
);

export const idxMerkleRoundPublished = pgTable(
  "idx_merkle_round_published",
  {
    chainId: integer("chain_id").notNull(),
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    blockNumber: bigint("block_number", { mode: "number" }).notNull(),
    campaign: text("campaign").notNull(),
    roundId: numeric("round_id").notNull(),
    root: text("root").notNull(),
    totalAmount: numeric("total_amount").notNull(),
    indexedAt: timestamp("indexed_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    primaryKey({ columns: [table.chainId, table.txHash, table.logIndex] }),
    index("idx_merkle_round_published_campaign_idx").on(
      table.chainId,
      table.campaign,
    ),
    check(
      "idx_merkle_round_published_campaign_lowercase",
      sql`${table.campaign} = lower(${table.campaign})`,
    ),
  ],
);

export const idxMerkleClaimed = pgTable(
  "idx_merkle_claimed",
  {
    chainId: integer("chain_id").notNull(),
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    blockNumber: bigint("block_number", { mode: "number" }).notNull(),
    campaign: text("campaign").notNull(),
    roundId: numeric("round_id").notNull(),
    leafIndex: numeric("leaf_index").notNull(),
    account: text("account").notNull(),
    amount: numeric("amount").notNull(),
    indexedAt: timestamp("indexed_at", { withTimezone: true })
      .notNull()
      .default(sql`public.mezucate_blockchain_now()`),
  },
  (table) => [
    primaryKey({ columns: [table.chainId, table.txHash, table.logIndex] }),
    index("idx_merkle_claimed_account_idx").on(table.chainId, table.account),
    index("idx_merkle_claimed_campaign_idx").on(table.chainId, table.campaign),
    check(
      "idx_merkle_claimed_campaign_lowercase",
      sql`${table.campaign} = lower(${table.campaign})`,
    ),
    check(
      "idx_merkle_claimed_account_lowercase",
      sql`${table.account} = lower(${table.account})`,
    ),
  ],
);

export type AllocationRoundRow = typeof allocationRounds.$inferSelect;
export type AllocationLeafRow = typeof allocationLeaves.$inferSelect;
