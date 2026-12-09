-- Mezucate campaign metadata + weekly contribution proofs
-- Epoch = unix timestamp / 604800 (same as Id20 RewardsBook _currentEpoch)

CREATE TABLE IF NOT EXISTS "campaigns" (
  "chain_id" integer NOT NULL,
  "address" text NOT NULL,
  "creator" text NOT NULL,
  "name" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "market_key" text,
  "id20" text,
  "gauge" text,
  "created_tx_hash" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "campaigns_address_lowercase" CHECK ("address" = lower("address")),
  CONSTRAINT "campaigns_creator_lowercase" CHECK ("creator" = lower("creator")),
  CONSTRAINT "campaigns_pkey" PRIMARY KEY ("chain_id", "address")
);

CREATE INDEX IF NOT EXISTS "campaigns_creator_idx" ON "campaigns" ("creator");

CREATE TABLE IF NOT EXISTS "contribution_proofs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "chain_id" integer NOT NULL,
  "campaign" text NOT NULL,
  "contributor" text NOT NULL,
  "epoch" integer NOT NULL,
  "title" text NOT NULL,
  "summary" text DEFAULT '' NOT NULL,
  "proof_url" text,
  "proof_text" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "contribution_proofs_campaign_lowercase" CHECK ("campaign" = lower("campaign")),
  CONSTRAINT "contribution_proofs_contributor_lowercase" CHECK ("contributor" = lower("contributor")),
  CONSTRAINT "contribution_proofs_epoch_nonneg" CHECK ("epoch" >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS "contribution_proofs_once_per_epoch_idx"
  ON "contribution_proofs" ("chain_id", "campaign", "contributor", "epoch");

CREATE INDEX IF NOT EXISTS "contribution_proofs_campaign_epoch_idx"
  ON "contribution_proofs" ("chain_id", "campaign", "epoch");

CREATE INDEX IF NOT EXISTS "contribution_proofs_contributor_idx"
  ON "contribution_proofs" ("contributor");
