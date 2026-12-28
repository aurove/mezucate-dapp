-- Store the latest blockchain block time and use it for Mezucate record timestamps.
CREATE TABLE IF NOT EXISTS public.mezucate_blockchain_clock (
  id integer PRIMARY KEY CHECK (id = 1),
  chain_id integer NOT NULL,
  block_number bigint NOT NULL,
  block_timestamp timestamp with time zone NOT NULL
);

ALTER TABLE public.mezucate_blockchain_clock ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.mezucate_blockchain_clock FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.mezucate_blockchain_now()
RETURNS timestamp with time zone
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public
AS $$
DECLARE
  result timestamp with time zone;
BEGIN
  SELECT block_timestamp INTO result
  FROM public.mezucate_blockchain_clock
  WHERE id = 1;

  IF result IS NULL THEN
    RAISE EXCEPTION 'Blockchain time has not been synchronized';
  END IF;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.mezucate_blockchain_now() FROM PUBLIC;

ALTER TABLE public."campaigns" ALTER COLUMN "created_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."campaigns" ALTER COLUMN "updated_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."contribution_proofs" ALTER COLUMN "created_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."contribution_proofs" ALTER COLUMN "updated_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."scan_cursors" ALTER COLUMN "updated_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."idx_campaign_created" ALTER COLUMN "indexed_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."idx_yield_allocated" ALTER COLUMN "indexed_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."idx_position_minted" ALTER COLUMN "indexed_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."matchbox_profiles" ALTER COLUMN "linked_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."matchbox_profiles" ALTER COLUMN "updated_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."growth_campaigns" ALTER COLUMN "created_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."growth_campaigns" ALTER COLUMN "updated_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."referral_codes" ALTER COLUMN "created_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."referrals" ALTER COLUMN "attributed_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."referrals" ALTER COLUMN "created_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."idx_yield_claimed" ALTER COLUMN "indexed_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."idx_gauge_rewards_claimed" ALTER COLUMN "indexed_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."idx_campaign_inbound_transfer" ALTER COLUMN "indexed_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."growth_activity_ranks" ALTER COLUMN "computed_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."allocation_rounds" ALTER COLUMN "created_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."allocation_leaves" ALTER COLUMN "created_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."idx_merkle_round_published" ALTER COLUMN "indexed_at" SET DEFAULT public.mezucate_blockchain_now();
ALTER TABLE public."idx_merkle_claimed" ALTER COLUMN "indexed_at" SET DEFAULT public.mezucate_blockchain_now();
