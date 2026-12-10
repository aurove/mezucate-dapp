-- Hook campaigns (off-chain name/description) to idx_campaign_created so
-- on-chain fields (creator, id20, gauge, create tx) are not duplicated.
-- FK columns are nullable until the create event is indexed; immutable once set.

-- One create event per campaign address (required for address→event lookup / FK fill).
CREATE UNIQUE INDEX IF NOT EXISTS "idx_campaign_created_campaign_uidx"
  ON "idx_campaign_created" ("chain_id", "campaign");

ALTER TABLE "campaigns"
  ADD COLUMN IF NOT EXISTS "create_tx_hash" text,
  ADD COLUMN IF NOT EXISTS "create_log_index" integer;

-- Backfill FK from indexed creates where possible.
UPDATE "campaigns" AS c
SET
  "create_tx_hash" = i."tx_hash",
  "create_log_index" = i."log_index"
FROM "idx_campaign_created" AS i
WHERE c."chain_id" = i."chain_id"
  AND c."address" = i."campaign"
  AND c."create_tx_hash" IS NULL;

-- Drop duplicated on-chain columns (source of truth is idx_campaign_created).
DROP INDEX IF EXISTS "campaigns_creator_idx";
ALTER TABLE "campaigns" DROP CONSTRAINT IF EXISTS "campaigns_creator_lowercase";
ALTER TABLE "campaigns" DROP COLUMN IF EXISTS "creator";
ALTER TABLE "campaigns" DROP COLUMN IF EXISTS "id20";
ALTER TABLE "campaigns" DROP COLUMN IF EXISTS "gauge";
ALTER TABLE "campaigns" DROP COLUMN IF EXISTS "created_tx_hash";

ALTER TABLE "campaigns"
  DROP CONSTRAINT IF EXISTS "campaigns_create_event_fk";

ALTER TABLE "campaigns"
  ADD CONSTRAINT "campaigns_create_event_fk"
  FOREIGN KEY ("chain_id", "create_tx_hash", "create_log_index")
  REFERENCES "idx_campaign_created" ("chain_id", "tx_hash", "log_index")
  ON DELETE SET NULL;

ALTER TABLE "campaigns"
  DROP CONSTRAINT IF EXISTS "campaigns_create_link_null_pair";
ALTER TABLE "campaigns"
  ADD CONSTRAINT "campaigns_create_link_null_pair"
  CHECK (
    ("create_tx_hash" IS NULL AND "create_log_index" IS NULL)
    OR ("create_tx_hash" IS NOT NULL AND "create_log_index" IS NOT NULL)
  );

-- Immutable-when-set: once linked, FK columns must not change.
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
