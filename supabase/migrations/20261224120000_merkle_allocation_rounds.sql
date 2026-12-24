-- Merkle allocation rounds + leaves (off-chain proof store for Campaign Merkle claims).
-- Also wide index tables for MerkleRoundPublished / MerkleClaimed.

CREATE TABLE IF NOT EXISTS allocation_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chain_id integer NOT NULL,
  campaign text NOT NULL,
  round_id numeric NOT NULL,
  epoch integer,
  root text NOT NULL,
  total numeric NOT NULL,
  tx_hash text,
  tree_dump jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT allocation_rounds_campaign_lowercase CHECK (campaign = lower(campaign)),
  CONSTRAINT allocation_rounds_epoch_nonneg CHECK (epoch IS NULL OR epoch >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS allocation_rounds_campaign_round_uidx
  ON allocation_rounds (chain_id, campaign, round_id);

CREATE INDEX IF NOT EXISTS allocation_rounds_campaign_idx
  ON allocation_rounds (chain_id, campaign);

CREATE TABLE IF NOT EXISTS allocation_leaves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES allocation_rounds (id) ON DELETE CASCADE,
  leaf_index integer NOT NULL,
  account text NOT NULL,
  amount numeric NOT NULL,
  proof jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT allocation_leaves_account_lowercase CHECK (account = lower(account)),
  CONSTRAINT allocation_leaves_index_nonneg CHECK (leaf_index >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS allocation_leaves_round_index_uidx
  ON allocation_leaves (round_id, leaf_index);

CREATE INDEX IF NOT EXISTS allocation_leaves_account_idx
  ON allocation_leaves (account);

CREATE TABLE IF NOT EXISTS idx_merkle_round_published (
  chain_id integer NOT NULL,
  tx_hash text NOT NULL,
  log_index integer NOT NULL,
  block_number bigint NOT NULL,
  campaign text NOT NULL,
  round_id numeric NOT NULL,
  root text NOT NULL,
  total_amount numeric NOT NULL,
  indexed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, tx_hash, log_index),
  CONSTRAINT idx_merkle_round_published_campaign_lowercase CHECK (campaign = lower(campaign))
);

CREATE INDEX IF NOT EXISTS idx_merkle_round_published_campaign_idx
  ON idx_merkle_round_published (chain_id, campaign);

CREATE TABLE IF NOT EXISTS idx_merkle_claimed (
  chain_id integer NOT NULL,
  tx_hash text NOT NULL,
  log_index integer NOT NULL,
  block_number bigint NOT NULL,
  campaign text NOT NULL,
  round_id numeric NOT NULL,
  leaf_index numeric NOT NULL,
  account text NOT NULL,
  amount numeric NOT NULL,
  indexed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, tx_hash, log_index),
  CONSTRAINT idx_merkle_claimed_campaign_lowercase CHECK (campaign = lower(campaign)),
  CONSTRAINT idx_merkle_claimed_account_lowercase CHECK (account = lower(account))
);

CREATE INDEX IF NOT EXISTS idx_merkle_claimed_account_idx
  ON idx_merkle_claimed (chain_id, account);

CREATE INDEX IF NOT EXISTS idx_merkle_claimed_campaign_idx
  ON idx_merkle_claimed (chain_id, campaign);
