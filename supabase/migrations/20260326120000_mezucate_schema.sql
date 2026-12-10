-- Mezucate baseline schema (fresh deploy).
-- Campaign meta + contribution proofs + shared event index.
-- Epoch = unix timestamp / 604800 (Id20 RewardsBook _currentEpoch).

-- ---------------------------------------------------------------------------
-- Event index (must exist before campaigns FK)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "scan_cursors" (
  "chain_id" integer NOT NULL,
  "event_key" text NOT NULL,
  "source_address" text NOT NULL,
  "from_block" bigint NOT NULL,
  "cursor_block" bigint NOT NULL,
  "cursor_block_hash" text,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "scan_cursors_source_lowercase" CHECK ("source_address" = lower("source_address")),
  CONSTRAINT "scan_cursors_cursor_gte_from_minus_one" CHECK ("cursor_block" >= "from_block" - 1),
  CONSTRAINT "scan_cursors_pkey" PRIMARY KEY ("chain_id", "event_key", "source_address")
);

CREATE TABLE IF NOT EXISTS "idx_campaign_created" (
  "chain_id" integer NOT NULL,
  "tx_hash" text NOT NULL,
  "log_index" integer NOT NULL,
  "block_number" bigint NOT NULL,
  "campaign" text NOT NULL,
  "id20" text NOT NULL,
  "gauge" text NOT NULL,
  "creator" text NOT NULL,
  "max_recipients" integer NOT NULL,
  "salt" text NOT NULL,
  "indexed_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "idx_campaign_created_campaign_lowercase" CHECK ("campaign" = lower("campaign")),
  CONSTRAINT "idx_campaign_created_id20_lowercase" CHECK ("id20" = lower("id20")),
  CONSTRAINT "idx_campaign_created_gauge_lowercase" CHECK ("gauge" = lower("gauge")),
  CONSTRAINT "idx_campaign_created_creator_lowercase" CHECK ("creator" = lower("creator")),
  CONSTRAINT "idx_campaign_created_pkey" PRIMARY KEY ("chain_id", "tx_hash", "log_index")
);

CREATE UNIQUE INDEX IF NOT EXISTS "idx_campaign_created_campaign_uidx"
  ON "idx_campaign_created" ("chain_id", "campaign");
CREATE INDEX IF NOT EXISTS "idx_campaign_created_creator_idx"
  ON "idx_campaign_created" ("chain_id", "creator");
CREATE INDEX IF NOT EXISTS "idx_campaign_created_id20_idx"
  ON "idx_campaign_created" ("chain_id", "id20");
CREATE INDEX IF NOT EXISTS "idx_campaign_created_block_idx"
  ON "idx_campaign_created" ("chain_id", "block_number");

CREATE TABLE IF NOT EXISTS "idx_yield_allocated" (
  "chain_id" integer NOT NULL,
  "tx_hash" text NOT NULL,
  "log_index" integer NOT NULL,
  "block_number" bigint NOT NULL,
  "campaign" text NOT NULL,
  "recipient" text NOT NULL,
  "amount" numeric NOT NULL,
  "indexed_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "idx_yield_allocated_campaign_lowercase" CHECK ("campaign" = lower("campaign")),
  CONSTRAINT "idx_yield_allocated_recipient_lowercase" CHECK ("recipient" = lower("recipient")),
  CONSTRAINT "idx_yield_allocated_pkey" PRIMARY KEY ("chain_id", "tx_hash", "log_index")
);

CREATE INDEX IF NOT EXISTS "idx_yield_allocated_recipient_idx"
  ON "idx_yield_allocated" ("chain_id", "recipient");
CREATE INDEX IF NOT EXISTS "idx_yield_allocated_campaign_idx"
  ON "idx_yield_allocated" ("chain_id", "campaign");
CREATE INDEX IF NOT EXISTS "idx_yield_allocated_block_idx"
  ON "idx_yield_allocated" ("chain_id", "block_number");

CREATE TABLE IF NOT EXISTS "idx_position_minted" (
  "chain_id" integer NOT NULL,
  "tx_hash" text NOT NULL,
  "log_index" integer NOT NULL,
  "block_number" bigint NOT NULL,
  "registry" text NOT NULL,
  "vault" text NOT NULL,
  "to" text NOT NULL,
  "token_id" numeric NOT NULL,
  "amount" numeric NOT NULL,
  "indexed_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "idx_position_minted_registry_lowercase" CHECK ("registry" = lower("registry")),
  CONSTRAINT "idx_position_minted_vault_lowercase" CHECK ("vault" = lower("vault")),
  CONSTRAINT "idx_position_minted_to_lowercase" CHECK ("to" = lower("to")),
  CONSTRAINT "idx_position_minted_pkey" PRIMARY KEY ("chain_id", "tx_hash", "log_index")
);

CREATE INDEX IF NOT EXISTS "idx_position_minted_vault_to_idx"
  ON "idx_position_minted" ("chain_id", "vault", "to");
CREATE INDEX IF NOT EXISTS "idx_position_minted_to_idx"
  ON "idx_position_minted" ("chain_id", "to");
CREATE INDEX IF NOT EXISTS "idx_position_minted_block_idx"
  ON "idx_position_minted" ("chain_id", "block_number");

-- ---------------------------------------------------------------------------
-- Campaign meta (off-chain name/description) + optional create-event FK
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "campaigns" (
  "chain_id" integer NOT NULL,
  "address" text NOT NULL,
  "name" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "market_key" text,
  "create_tx_hash" text,
  "create_log_index" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "campaigns_address_lowercase" CHECK ("address" = lower("address")),
  CONSTRAINT "campaigns_create_link_null_pair" CHECK (
    ("create_tx_hash" IS NULL AND "create_log_index" IS NULL)
    OR ("create_tx_hash" IS NOT NULL AND "create_log_index" IS NOT NULL)
  ),
  CONSTRAINT "campaigns_pkey" PRIMARY KEY ("chain_id", "address"),
  CONSTRAINT "campaigns_create_event_fk"
    FOREIGN KEY ("chain_id", "create_tx_hash", "create_log_index")
    REFERENCES "idx_campaign_created" ("chain_id", "tx_hash", "log_index")
    ON DELETE SET NULL
);

CREATE OR REPLACE FUNCTION campaigns_lock_create_event_link()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.create_tx_hash IS NOT NULL
     AND (
       NEW.create_tx_hash IS DISTINCT FROM OLD.create_tx_hash
       OR NEW.create_log_index IS DISTINCT FROM OLD.create_log_index
     ) THEN
    RAISE EXCEPTION 'campaigns create-event link is immutable once set';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS campaigns_lock_create_event_link_trg ON "campaigns";
CREATE TRIGGER campaigns_lock_create_event_link_trg
  BEFORE UPDATE ON "campaigns"
  FOR EACH ROW
  EXECUTE FUNCTION campaigns_lock_create_event_link();

-- ---------------------------------------------------------------------------
-- Weekly contribution proofs
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- Server-only access: enable RLS, no anon/authenticated policies.
-- The Next.js app uses DATABASE_URL (postgres / service role), not PostgREST.
-- ---------------------------------------------------------------------------

ALTER TABLE "scan_cursors" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idx_campaign_created" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idx_yield_allocated" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idx_position_minted" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "campaigns" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contribution_proofs" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "scan_cursors" FROM anon, authenticated;
REVOKE ALL ON TABLE "idx_campaign_created" FROM anon, authenticated;
REVOKE ALL ON TABLE "idx_yield_allocated" FROM anon, authenticated;
REVOKE ALL ON TABLE "idx_position_minted" FROM anon, authenticated;
REVOKE ALL ON TABLE "campaigns" FROM anon, authenticated;
REVOKE ALL ON TABLE "contribution_proofs" FROM anon, authenticated;
