# Mezucate campaign storage

Off-chain Postgres storage for campaign metadata and weekly contribution proofs.
Mirrors the root `aurove/dapp` Drizzle + Supabase migrations pattern.

## Stack

| Piece | Location |
|-------|----------|
| Schema | `src/lib/db/schema.ts` |
| Lazy DB client | `src/lib/db/index.ts` (requires `DATABASE_URL` on first query) |
| Drizzle Kit | `drizzle.config.ts` → `supabase/migrations` |
| SQL migrations | `supabase/migrations/*.sql` (lexicographic). Deploy runner: `scripts/migrate.mjs` → `schema_migrations` |
| APIs | `GET /api/campaigns?chainId=` (batched list + funds snapshot), `/api/campaigns/[address]`, `POST /api/campaigns/funds-snapshot`, `/api/campaigns/[address]/proofs` |

## Vercel deploy migrations

`pnpm run build` runs `node scripts/migrate.mjs` before `next build` (also set as `buildCommand` in `vercel.json`). On Vercel, `DATABASE_URL` must be present; the script prefers `DIRECT_URL` / `DATABASE_URL_UNPOOLED` / `POSTGRES_URL_NON_POOLING` when set (session / non-pooler). Each `*.sql` file is applied once and recorded in `schema_migrations`. Local builds without `DATABASE_URL` skip migrations.

## Tables

### `matchbox_profiles`

Optional Matchbox link data. Primary key `wallet_address` (lowercase). Written on OAuth callback when a user links from Settings. Stores `matchbox_sub`, `wallet_network`, `discord_id`, `discord_joined_at` (Mezo Discord join date), and optional Discord profile fields when granted. Scopes requested: `openid`, `wallet`, `discord:id`, `discord:membership`.

### `campaigns`

Primary key `(chain_id, address)`. Stores **off-chain** name/description (and optional `market_key`), plus a **display-cache funds snapshot** (`total_principal`, `allocated_yield`, `unallocated_yield`, `accrued_yield`, `registry`, `id20_symbol`, `id20_decimals`, `funds_updated_at`). Legacy campaigns that deploy a Merkle replacement also store `migrated_to`, `migrated_from`, and `migration_notice`. The old campaign points at the successor and shows the notice; the new campaign records its origin. Ordinary metadata edits leave those pointer fields unchanged.

On-chain create facts (`creator`, `id20`, `gauge`, create tx) live in `idx_campaign_created` only. This table links via nullable FK `(create_tx_hash, create_log_index)` → `idx_campaign_created`; the link is **immutable once set** (DB trigger). Reads join meta ∪ create event. When a create event is ingested, a **stub** `campaigns` row is upserted (empty name/description, FK linked) so fresh databases list every indexed campaign before anyone edits meta.

Funds snapshot is written by `POST /api/campaigns/funds-snapshot` after client on-chain enrich (Discover / lists / detail). It is **not** payout authority — chain remains truth for deposits, allocation, and claims. First paint for Discover and campaign pages uses the snapshot; multicall refresh then write-back keeps it warm.

### `allocation_rounds` / `allocation_leaves`

Off-chain Merkle proof store for `Campaign.publishMerkleRound`. Unique `(chain_id, campaign, round_id)`. Leaves store `(leaf_index, account, amount, proof)`. Written by creator-signed `POST /api/campaigns/[address]/merkle-rounds` after the server re-reads the on-chain round root/total and verifies each leaf proof against that root. Claims fetch proofs via `GET /api/campaigns/[address]/merkle-proof` or `GET /api/merkle-leaves`. Payout authority remains on-chain `settleMerkle` into `claimable`, then `claim(account)`.

### `contribution_proofs`

Unique `(chain_id, campaign, contributor, epoch)`. Contributors may submit **one proof per epoch**.

Proof POST uses a wallet signature. Matchbox Mezo Discord membership ≥ 30 days is optional and off by default (server-only `MATCHBOX_PROOF_GATE`; `src/lib/storage/matchbox-proof-gate.ts`). The client learns the policy from `GET /api/auth/session` and `GET /api/campaigns/[address]/proofs`.

Epoch matches Id20 `RewardsBook`:

```text
epoch = floor(unix_timestamp / 604800)   # 1 week
```

**Reward lag:** proofs submitted in epoch N are selected for creator allocation in epoch N+1 (`allocationProofEpoch()` = `currentEpoch() - 1` in the Creator panel). On-chain `allocateRewards` itself is epoch-independent.

### Growth Campaign (`growth_campaigns`, `referral_codes`, `referrals`, `growth_activity_ranks`)

Special referral promotion backed by an on-chain **avMEZOm** Campaign. Tables:

- `growth_campaigns` — chain, campaign address, **whitelisted creator**, market key, status
- `referral_codes` — unique code per eligible referrer (Amateur+ / ≥20th percentile)
- `referrals` — immutable referrer→referred attribution (new Mezucate users only)
- `growth_activity_ranks` — materialized lifetime weighted score, percentile, level (1–5)

Register with `pnpm deploy:growth:testnet` (also runs after `deploy:testnet:sync`). Creator whitelist = the linked campaign’s on-chain creator. Optional bootstrap from `MEZUCATE_GROWTH_CAMPAIGN` when no active row exists. APIs under `/api/growth/*`. UI: `/app/growth`, invite links `/r/[code]`. **Hidden from Discover and campaign lists.**

**Leaderboard:** `GET /api/growth/leaderboard` lists every wallet stored for the chain (proofs, positions, allocations, claims, referrals, Google/Matchbox/faucet links, and scored ranks), ranked by lifetime score. Wallets with no score show as Unranked and sort after scored wallets. Results are paginated. Pass `wallet` to include that connected wallet’s rank.

**Activity score:** donation-haircut-weighted Merkle allocation leaves on avMEZOm
campaigns, plus leftover ballot `YieldAllocated` while those campaigns remain
claimable. Unclaimed allocations still count. Claimed Merkle rows fill in when a
leaf was not persisted. Haircut uses the RewardsBook epoch of the publish
transaction, not the proof week stored on `allocation_rounds`.
`weighted = amount × Y / (Y + D)` for that allocation epoch, where **Y** =
sum of `GaugeRewardsClaimed` and **D** = classified Id20 donations (inbound
Transfer → campaign excluding same-tx deposit or gauge harvest) in that same epoch.

**Levels (2go-style):** Novice → Amateur → Senior → Professional → Master by
lifetime percentile among wallets with score &gt; 0. Env knobs:
`MEZUCATE_GROWTH_REFLINK_PERCENTILE` (default 20), `MEZUCATE_GROWTH_REWARD_PERCENTILE`
(default 60), `MEZUCATE_GROWTH_GATE_MIN_USERS` (default 100). While scored wallets
are at or below that minimum, every scored wallet can generate a reflink and earn
referral rewards; percentile gates switch on at the next scored wallet. Existing
reflinks and attributions stay valid after gates turn on. Matchbox/Discord is
**not** a Growth gate. Hourly Vercel
Schedule `growth-ranks` → `GET /api/cron/growth-ranks` (Bearer `CRON_SECRET`)
plus on-demand refresh. Creator allocates via
`/api/growth/allocation-preview` using **per-epoch weighted** activity of referrals
of reward-eligible referrers.

## Donate (on-chain)

Unsolicited Id20 transfers into a campaign are treated as donations: they raise `accruedYield` / `unallocatedYield` and are **not** sponsor principal (no mPOS). Dapp Sponsor drawer → **Donate**:

- **BTC / MEZO** — underlying Mezo BTC/MEZO (not wallet Id20): approve Aurove Ledger → `depositErc20` (managed tranche) → `safeTransferFrom` wrap to campaign Id20 → ERC-20 `transfer` to the campaign (`src/lib/campaigns/donateSteps.ts`, `src/lib/markets/earn.ts`).
- **MUSD** — approve Mezo CL router, swap MUSD → campaign Id20 with `recipient = campaign` (`donateMusdRouteForMarket`). See [`musd.md`](./musd.md) for cash-out and Ignition-facing MUSD docs.

## Deposit / sponsor (on-chain → mPOS)

Sponsor drawer → **Deposit** funds principal and mints mPOS (`Campaign.deposit`):

- **Id20** — approve campaign → `deposit`
- **BTC / MEZO** — same Earn wrap as donate, then approve → `deposit` (mPOS)
- **MUSD** — CL swap MUSD → Id20 to the wallet (pool quote), then approve → `deposit`

Donate remains the non-withdrawable surplus path (no mPOS).

## Auth

Writes and private Growth reads require a wallet `personal_sign` over a canonical message (`src/lib/storage/wallet-auth.ts`).

- Metadata PUT: signer must be the on-chain campaign `creator`
- Proof POST: signer is the contributor; only current epoch accepted. When server env `MATCHBOX_PROOF_GATE` is on, the signer must also have a `matchbox_profiles` row for that wallet with Mezo Discord membership (`discord_id` + `discord_joined_at`) of at least **30 days** (`PROOF_DISCORD_MIN_MEMBERSHIP_DAYS`); UI mirrors that policy from the session/proofs APIs. Failure → HTTP 403. Default is off. The flag is not a `NEXT_PUBLIC_` variable.
- Growth referral code / attribute POST: signer is the referrer or new user
- Growth dashboard / eligibility POST: signer must own the wallet; `at` must be fresh (15 minutes). Open GET with `?wallet=` is rejected (401).

## Local setup

1. From aurove root: `pnpm supabase:start` (Docker required)
2. Copy Postgres URL into `mezucate/dapp/.env.local` as `DATABASE_URL`
3. Apply the baseline migration:

```bash
pnpm db:migrate:deploy
# or:
psql "$DATABASE_URL" -f supabase/migrations/20260326120000_mezucate_schema.sql
psql "$DATABASE_URL" -f supabase/migrations/20261210140000_matchbox_profiles.sql
psql "$DATABASE_URL" -f supabase/migrations/20261210180000_growth_campaign.sql
```

Without `DATABASE_URL`, the dapp still runs: meta falls back to `localStorage`, and the proofs panel shows storage offline. Vercel production builds require `DATABASE_URL` so migrations run.

## Event index

On-chain event indexing (shared cursors + wide projected tables) is documented in
[`event-index.md`](./event-index.md). Auth model **#1** is open ingest with
validation. The baseline migration includes `scan_cursors` and the `idx_*` tables.
