# Mezucate event index

Frontend-driven, storage-efficient indexing of interested on-chain events into
shared Postgres. New browser sessions **do not re-scan** history already stored;
they only advance contiguous cursors tipward.

## Auth model #1 — Open ingest with validation

**This is intentional.** There is no wallet signature on ingest.

| Layer | Rule |
|-------|------|
| Presence | `DATABASE_URL` required (`configured: false` / 503 otherwise) |
| Chain | Allowlist: Mezo testnet `31611`, mainnet `31612` |
| Event | `eventKey` must exist in `src/lib/index/registry.ts` |
| Source | `sourceAddress` must be a registered scan target for that event |
| Contiguity | `fromBlock` must equal `cursor_block + 1`; ranges are limited to 10,001 inclusive blocks |
| Batch | ≤ 500 client-submitted logs per POST |
| RPC verification | Server checks the RPC chain ID and tip hash, checks the previous cursor hash for a reorg, queries the registered event/address over the requested range, and compares every submitted identity and decoded payload with canonical logs |
| Stored rows | The index stores the RPC-decoded canonical event set (including events omitted by the caller); PK upsert on `(chain_id, tx_hash, log_index)` |

Suitable for local/shared team databases and controlled deploys. RPC availability
is required for ingestion. A changed previous cursor hash stops ingestion with
HTTP 409; an operator must reconcile the affected indexed stream before retrying.
If the ingest API is exposed on the public internet, add rate limits or edge auth
— do not silently switch to signed ingest without updating this doc.

Implementation notes live in `src/lib/index/ingest.ts`.

## Storage model

### `scan_cursors`

One row per `(chain_id, event_key, source_address)`:

- `from_block` — first interested block (factory deploy or campaign create)
- `cursor_block` — last **contiguously** indexed block
- `cursor_block_hash` — optional tip hash

This is cheaper than storing every scanned range.

### Wide projected tables

| Table | Event | Typical filters |
|-------|--------|-----------------|
| `idx_campaign_created` | `CampaignCreated` | `creator`, `id20` |
| `idx_yield_allocated` | `YieldAllocated` | `recipient`, `campaign` |
| `idx_yield_claimed` | `YieldClaimed` | `recipient`, `campaign`, `epoch` |
| `idx_gauge_rewards_claimed` | `GaugeRewardsClaimed` | `campaign`, `epoch` |
| `idx_campaign_inbound_transfer` | Id20 `Transfer` → campaign | `campaign`, `epoch` (donate classified at score time) |
| `idx_position_minted` | `PositionMinted` | `vault`+`to`, `to` |
| `idx_merkle_round_published` | `MerkleRoundPublished` | `campaign` |
| `idx_merkle_claimed` | `MerkleClaimed` | `account`, `campaign` |

No raw `topics` / calldata blobs. Amounts are `numeric` (wei). Addresses are
lowercase text with CHECK constraints.

## Flow

1. `EventIndexSync` (app shell) advances cursors in the background at most about
   once per minute per chain (list fetches do **not** await tipward sync).
2. Browser `eth_getLogs` only for `cursor_block+1 → latest` (chunked ≤ 10_000).
   Sync shares one cursors fetch and one tip block per pass; warm cursors skip RPC.
3. `POST /api/index/ingest` verifies submitted rows against RPC logs, stores the canonical set, advances the cursor, and upserts a `campaigns` subscriber stub for new creates.
4. Discover / Your campaigns paint from `GET /api/campaigns?chainId=` (create ∪
   meta) or `GET /api/index/events/[eventKey]`, then enrich funds via multicall.
5. Live vault state (`totalPrincipal`, `shareOf`, …) stays on-chain multicalls.

`yield_allocated`, `yield_claimed`, `gauge_rewards_claimed`,
`merkle_round_published`, and `merkle_claimed` are **per campaign clone**:
after `campaign_created` is indexed, cursors appear for each campaign address. `campaign_inbound_transfer` scans the avMEZOm Id20 token and
stores Transfer rows whose `to` is an indexed campaign. Growth scoring treats a
transfer as a **donation** when its tx is not also a `PositionMinted`
(vault=campaign) or `GaugeRewardsClaimed` for that campaign. Claim / gauge /
inbound tables store `block_timestamp` and RewardsBook `epoch`.

## Apply migration

```bash
# From aurove root (Docker + supabase already running):
pnpm supabase:start

psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
  -f mezucate/dapp/supabase/migrations/20260326120000_mezucate_schema.sql
```

## REST

| Method | Path | Role |
|--------|------|------|
| GET | `/api/index/cursors?chainId=` | Shared cursors (add `counts=1` for row totals) |
| POST | `/api/index/ingest` | Auth model #1 write path |
| GET | `/api/index/events/[eventKey]?…` | Filtered wide rows |

## GraphQL (Supabase pg_graphql)

Local Studio: http://127.0.0.1:54323 → API Docs → GraphQL.

Example:

```graphql
{
  idxCampaignCreatedCollection(
    filter: { creator: { equalTo: "0x6e1126ea838da392a55d8dded9badecca5835114" } }
    orderBy: [BLOCK_NUMBER_DESC]
  ) {
    edges {
      node {
        campaign
        id20
        creator
        maxRecipients
        blockNumber
        txHash
      }
    }
  }
}
```

## Hooking other tables (no duplicated on-chain columns)

Pattern used by `campaigns` ↔ `idx_campaign_created`:

1. Keep off-chain-only columns on the app table (`name`, `description`, …).
2. Add a nullable FK to the event row PK (`create_tx_hash`, `create_log_index`).
3. Enforce **immutable when set** (trigger + `COALESCE` on upsert).
4. Resolve reads with a left join; expose `creator` / `id20` / … from the event table.
5. On ingest, **upsert a subscriber stub** (`linkCampaignMetaToCreateEvent`): insert
   `campaigns` with empty name/description linked to the create-event PK when
   missing; if meta already exists, only fill a null FK. Fresh databases therefore
   get one `campaigns` row per indexed create as the frontend advances cursors.
   `GET /api/index/cursors` is read-mostly and does **not** run the backfill loop
   (that was a multi-second live latency bug); use
   `ensureCampaignsSubscribedToCreateEvents` only for one-off catch-up scripts.

See baseline `supabase/migrations/20260326120000_mezucate_schema.sql` and
`src/lib/storage/campaigns.ts`.

## How to add an event

1. Add a wide table in `src/lib/db/schema.ts` + SQL migration under `supabase/migrations/`.
2. Register the event in `src/lib/index/registry.ts` (`sourceKind`: `contract` or `indexed_campaigns`).
3. Add an upsert branch in `src/lib/index/ingest.ts`.
4. Expose filters in `src/lib/index/query.ts` / events route if the UI needs them.
5. Optionally wire a fetch helper to prefer the index (RPC fallback remains).
6. If another table needs those facts, FK to the event row — do not copy columns.

No change to the cursor/ingest protocol is required.
