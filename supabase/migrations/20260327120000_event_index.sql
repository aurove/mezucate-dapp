-- Mezucate event index: contiguous scan cursors + wide projected event tables.
-- Auth model #1: open ingest with validation (see docs/event-index.md).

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
