-- Mezucate Growth Campaign (special referral promotion) + YieldClaimed index.

CREATE TABLE IF NOT EXISTS "growth_campaigns" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "chain_id" integer NOT NULL,
  "campaign_address" text NOT NULL,
  "creator_wallet" text NOT NULL,
  "market_key" text NOT NULL DEFAULT 'avMEZOm',
  "name" text NOT NULL DEFAULT 'Mezucate Growth Campaign',
  "status" text NOT NULL DEFAULT 'active',
  "discord_min_days" integer NOT NULL DEFAULT 30,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "growth_campaigns_campaign_lowercase"
    CHECK ("campaign_address" = lower("campaign_address")),
  CONSTRAINT "growth_campaigns_creator_lowercase"
    CHECK ("creator_wallet" = lower("creator_wallet")),
  CONSTRAINT "growth_campaigns_status_check"
    CHECK ("status" IN ('draft', 'active', 'paused', 'ended')),
  CONSTRAINT "growth_campaigns_discord_min_days_pos"
    CHECK ("discord_min_days" >= 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS "growth_campaigns_chain_campaign_uidx"
  ON "growth_campaigns" ("chain_id", "campaign_address");

CREATE INDEX IF NOT EXISTS "growth_campaigns_creator_idx"
  ON "growth_campaigns" ("chain_id", "creator_wallet");

CREATE TABLE IF NOT EXISTS "referral_codes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "growth_campaign_id" uuid NOT NULL REFERENCES "growth_campaigns"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "referrer" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "referral_codes_code_format"
    CHECK ("code" ~ '^[A-Z0-9]{6,12}$'),
  CONSTRAINT "referral_codes_referrer_lowercase"
    CHECK ("referrer" = lower("referrer"))
);

CREATE UNIQUE INDEX IF NOT EXISTS "referral_codes_code_uidx"
  ON "referral_codes" ("code");

CREATE UNIQUE INDEX IF NOT EXISTS "referral_codes_campaign_referrer_uidx"
  ON "referral_codes" ("growth_campaign_id", "referrer");

CREATE INDEX IF NOT EXISTS "referral_codes_referrer_idx"
  ON "referral_codes" ("referrer");

CREATE TABLE IF NOT EXISTS "referrals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "growth_campaign_id" uuid NOT NULL REFERENCES "growth_campaigns"("id") ON DELETE CASCADE,
  "referrer" text NOT NULL,
  "referred" text NOT NULL,
  "referral_code" text NOT NULL,
  "status" text NOT NULL DEFAULT 'verified',
  "attributed_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "referrals_referrer_lowercase"
    CHECK ("referrer" = lower("referrer")),
  CONSTRAINT "referrals_referred_lowercase"
    CHECK ("referred" = lower("referred")),
  CONSTRAINT "referrals_no_self"
    CHECK ("referrer" <> "referred"),
  CONSTRAINT "referrals_status_check"
    CHECK ("status" IN ('pending', 'verified', 'rejected'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "referrals_campaign_referred_uidx"
  ON "referrals" ("growth_campaign_id", "referred");

CREATE INDEX IF NOT EXISTS "referrals_campaign_referrer_idx"
  ON "referrals" ("growth_campaign_id", "referrer");

CREATE INDEX IF NOT EXISTS "referrals_referred_idx"
  ON "referrals" ("referred");

-- Wide projection: Campaign.YieldClaimed (source = campaign clone)
CREATE TABLE IF NOT EXISTS "idx_yield_claimed" (
  "chain_id" integer NOT NULL,
  "tx_hash" text NOT NULL,
  "log_index" integer NOT NULL,
  "block_number" bigint NOT NULL,
  "block_timestamp" bigint NOT NULL,
  "epoch" integer NOT NULL,
  "campaign" text NOT NULL,
  "recipient" text NOT NULL,
  "amount" numeric NOT NULL,
  "indexed_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "idx_yield_claimed_campaign_lowercase"
    CHECK ("campaign" = lower("campaign")),
  CONSTRAINT "idx_yield_claimed_recipient_lowercase"
    CHECK ("recipient" = lower("recipient")),
  CONSTRAINT "idx_yield_claimed_epoch_nonneg"
    CHECK ("epoch" >= 0),
  PRIMARY KEY ("chain_id", "tx_hash", "log_index")
);

CREATE INDEX IF NOT EXISTS "idx_yield_claimed_recipient_epoch_idx"
  ON "idx_yield_claimed" ("chain_id", "recipient", "epoch");

CREATE INDEX IF NOT EXISTS "idx_yield_claimed_campaign_idx"
  ON "idx_yield_claimed" ("chain_id", "campaign");

CREATE INDEX IF NOT EXISTS "idx_yield_claimed_epoch_idx"
  ON "idx_yield_claimed" ("chain_id", "epoch");

CREATE INDEX IF NOT EXISTS "idx_yield_claimed_block_idx"
  ON "idx_yield_claimed" ("chain_id", "block_number");

ALTER TABLE "growth_campaigns" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "referral_codes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "referrals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idx_yield_claimed" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "growth_campaigns" FROM anon, authenticated;
REVOKE ALL ON TABLE "referral_codes" FROM anon, authenticated;
REVOKE ALL ON TABLE "referrals" FROM anon, authenticated;
REVOKE ALL ON TABLE "idx_yield_claimed" FROM anon, authenticated;
