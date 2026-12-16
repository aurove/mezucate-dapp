-- Display cache for campaign funds (principal / yield) so Discover + detail
-- can paint from Postgres before on-chain multicall refresh + write-back.

alter table public.campaigns
  add column if not exists total_principal numeric,
  add column if not exists allocated_yield numeric,
  add column if not exists unallocated_yield numeric,
  add column if not exists accrued_yield numeric,
  add column if not exists registry text,
  add column if not exists id20_symbol text,
  add column if not exists id20_decimals integer,
  add column if not exists funds_updated_at timestamptz;

alter table public.campaigns
  drop constraint if exists campaigns_registry_lowercase;
alter table public.campaigns
  add constraint campaigns_registry_lowercase
  check (registry is null or registry = lower(registry));

alter table public.campaigns
  drop constraint if exists campaigns_id20_decimals_range;
alter table public.campaigns
  add constraint campaigns_id20_decimals_range
  check (id20_decimals is null or (id20_decimals >= 0 and id20_decimals <= 36));
