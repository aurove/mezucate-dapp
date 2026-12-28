-- Off-chain successor pointer and notice for legacy → Merkle campaign migration.
-- Old campaign rows point at the replacement; the replacement can record its origin.

alter table public.campaigns
  add column if not exists migrated_to text,
  add column if not exists migrated_from text,
  add column if not exists migration_notice text;

alter table public.campaigns
  drop constraint if exists campaigns_migrated_to_lowercase;
alter table public.campaigns
  add constraint campaigns_migrated_to_lowercase
  check (migrated_to is null or migrated_to = lower(migrated_to));

alter table public.campaigns
  drop constraint if exists campaigns_migrated_from_lowercase;
alter table public.campaigns
  add constraint campaigns_migrated_from_lowercase
  check (migrated_from is null or migrated_from = lower(migrated_from));

alter table public.campaigns
  drop constraint if exists campaigns_migrated_to_not_self;
alter table public.campaigns
  add constraint campaigns_migrated_to_not_self
  check (migrated_to is null or migrated_to <> address);

alter table public.campaigns
  drop constraint if exists campaigns_migrated_from_not_self;
alter table public.campaigns
  add constraint campaigns_migrated_from_not_self
  check (migrated_from is null or migrated_from <> address);
