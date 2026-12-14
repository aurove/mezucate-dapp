-- Growth activity-percentile levels: gauge harvest + inbound Id20 transfers + rank cache.

CREATE TABLE IF NOT EXISTS "idx_gauge_rewards_claimed" (
  "chain_id" integer NOT NULL,
  "tx_hash" text NOT NULL,
  "log_index" integer NOT NULL,
  "block_number" bigint NOT NULL,
  "block_timestamp" bigint NOT NULL,
  "epoch" integer NOT NULL,
  "campaign" text NOT NULL,
  "caller" text NOT NULL,
  "claimed" numeric NOT NULL,
  "unallocated_yield" numeric NOT NULL,
  "indexed_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "idx_gauge_rewards_claimed_campaign_lowercase"
    CHECK ("campaign" = lower("campaign")),
  CONSTRAINT "idx_gauge_rewards_claimed_caller_lowercase"
    CHECK ("caller" = lower("caller")),
  CONSTRAINT "idx_gauge_rewards_claimed_epoch_nonneg"
    CHECK ("epoch" >= 0),
  PRIMARY KEY ("chain_id", "tx_hash", "log_index")
);

CREATE INDEX IF NOT EXISTS "idx_gauge_rewards_claimed_campaign_epoch_idx"
  ON "idx_gauge_rewards_claimed" ("chain_id", "campaign", "epoch");

CREATE INDEX IF NOT EXISTS "idx_gauge_rewards_claimed_epoch_idx"
  ON "idx_gauge_rewards_claimed" ("chain_id", "epoch");

CREATE INDEX IF NOT EXISTS "idx_gauge_rewards_claimed_block_idx"
  ON "idx_gauge_rewards_claimed" ("chain_id", "block_number");

-- All Id20 Transfer → campaign. Donate = rows whose tx is not also a
-- PositionMinted (vault=campaign) or GaugeRewardsClaimed for that campaign.
CREATE TABLE IF NOT EXISTS "idx_campaign_inbound_transfer" (
  "chain_id" integer NOT NULL,
  "tx_hash" text NOT NULL,
  "log_index" integer NOT NULL,
  "block_number" bigint NOT NULL,
  "block_timestamp" bigint NOT NULL,
  "epoch" integer NOT NULL,
  "campaign" text NOT NULL,
  "from_wallet" text NOT NULL,
  "amount" numeric NOT NULL,
  "token" text NOT NULL,
  "indexed_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "idx_campaign_inbound_transfer_campaign_lowercase"
    CHECK ("campaign" = lower("campaign")),
  CONSTRAINT "idx_campaign_inbound_transfer_from_lowercase"
    CHECK ("from_wallet" = lower("from_wallet")),
  CONSTRAINT "idx_campaign_inbound_transfer_token_lowercase"
    CHECK ("token" = lower("token")),
  CONSTRAINT "idx_campaign_inbound_transfer_epoch_nonneg"
    CHECK ("epoch" >= 0),
  PRIMARY KEY ("chain_id", "tx_hash", "log_index")
);

CREATE INDEX IF NOT EXISTS "idx_campaign_inbound_transfer_campaign_epoch_idx"
  ON "idx_campaign_inbound_transfer" ("chain_id", "campaign", "epoch");

CREATE INDEX IF NOT EXISTS "idx_campaign_inbound_transfer_epoch_idx"
  ON "idx_campaign_inbound_transfer" ("chain_id", "epoch");

CREATE INDEX IF NOT EXISTS "idx_campaign_inbound_transfer_block_idx"
  ON "idx_campaign_inbound_transfer" ("chain_id", "block_number");

CREATE TABLE IF NOT EXISTS "growth_activity_ranks" (
  "chain_id" integer NOT NULL,
  "wallet" text NOT NULL,
  "lifetime_score" numeric NOT NULL,
  "percentile" integer NOT NULL,
  "level" integer NOT NULL,
  "level_name" text NOT NULL,
  "computed_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "growth_activity_ranks_wallet_lowercase"
    CHECK ("wallet" = lower("wallet")),
  CONSTRAINT "growth_activity_ranks_percentile_range"
    CHECK ("percentile" >= 0 AND "percentile" <= 100),
  CONSTRAINT "growth_activity_ranks_level_range"
    CHECK ("level" >= 1 AND "level" <= 5),
  PRIMARY KEY ("chain_id", "wallet")
);

CREATE INDEX IF NOT EXISTS "growth_activity_ranks_level_idx"
  ON "growth_activity_ranks" ("chain_id", "level");

CREATE INDEX IF NOT EXISTS "growth_activity_ranks_percentile_idx"
  ON "growth_activity_ranks" ("chain_id", "percentile");

ALTER TABLE "idx_gauge_rewards_claimed" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idx_campaign_inbound_transfer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "growth_activity_ranks" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "idx_gauge_rewards_claimed" FROM anon, authenticated;
REVOKE ALL ON TABLE "idx_campaign_inbound_transfer" FROM anon, authenticated;
REVOKE ALL ON TABLE "growth_activity_ranks" FROM anon, authenticated;
