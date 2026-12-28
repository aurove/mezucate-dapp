-- Google accounts (Supabase Auth) linked to Mezucate wallets.
-- Proof posts, campaign creation, and the testnet faucet require a Gmail link.

CREATE TABLE IF NOT EXISTS "google_wallet_links" (
  "user_id" uuid NOT NULL,
  "email" text NOT NULL,
  "wallet_address" text NOT NULL,
  "linked_at" timestamp with time zone DEFAULT public.mezucate_blockchain_now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT public.mezucate_blockchain_now() NOT NULL,
  CONSTRAINT "google_wallet_links_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "google_wallet_links_wallet_lowercase"
    CHECK ("wallet_address" = lower("wallet_address")),
  CONSTRAINT "google_wallet_links_email_lowercase"
    CHECK ("email" = lower("email"))
);

CREATE UNIQUE INDEX IF NOT EXISTS "google_wallet_links_wallet_uidx"
  ON "google_wallet_links" ("wallet_address");

CREATE UNIQUE INDEX IF NOT EXISTS "google_wallet_links_email_uidx"
  ON "google_wallet_links" ("email");

-- One cooldown row per Google account. Wallets linked to that account share it.
CREATE TABLE IF NOT EXISTS "faucet_claims" (
  "user_id" uuid NOT NULL,
  "wallet_address" text NOT NULL,
  "last_claim_at" timestamp with time zone NOT NULL,
  "next_eligible_at" timestamp with time zone NOT NULL,
  "tx_hash" text,
  CONSTRAINT "faucet_claims_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "faucet_claims_wallet_lowercase"
    CHECK ("wallet_address" = lower("wallet_address"))
);

ALTER TABLE "google_wallet_links" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "faucet_claims" ENABLE ROW LEVEL SECURITY;
