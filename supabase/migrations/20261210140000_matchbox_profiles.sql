-- Matchbox-linked profile facts (optional; wallet remains primary app identity).
-- Populated when a user links Matchbox from Settings (discord:id + membership scopes).

CREATE TABLE IF NOT EXISTS "matchbox_profiles" (
  "wallet_address" text NOT NULL,
  "matchbox_sub" text NOT NULL,
  "wallet_network" text,
  "discord_id" text,
  "discord_joined_at" timestamp with time zone,
  "discord_username" text,
  "discord_display_name" text,
  "discord_avatar_url" text,
  "linked_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "matchbox_profiles_wallet_lowercase"
    CHECK ("wallet_address" = lower("wallet_address")),
  CONSTRAINT "matchbox_profiles_pkey" PRIMARY KEY ("wallet_address")
);

CREATE UNIQUE INDEX IF NOT EXISTS "matchbox_profiles_sub_uidx"
  ON "matchbox_profiles" ("matchbox_sub");

CREATE INDEX IF NOT EXISTS "matchbox_profiles_discord_id_idx"
  ON "matchbox_profiles" ("discord_id")
  WHERE "discord_id" IS NOT NULL;
