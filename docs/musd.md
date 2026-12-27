# MUSD as a medium of exchange

Mezucate uses **MUSD** (Mezo’s Bitcoin-backed stablecoin) as a practical funding and exit asset for creator rewards. On-chain campaign claims always pay the campaign’s **Id20** (avBTCm or avMEZOm). MUSD enters and leaves through Mezo concentrated-liquidity (CL) swaps in the app.

This satisfies the [Mezo Ignition](https://www.supernormal.foundation/initiative/mezo-ignition-program) criterion to integrate MUSD as a medium of exchange (alongside Mezo testnet deployment). Parent hub: [`../../docs/ignition/README.md`](../../docs/ignition/README.md).

## Protocol vs product

| Step | Asset |
|------|--------|
| Sponsor deposit / withdraw | Campaign Id20 (mPOS principal) |
| Donate surplus | Id20 (direct), or BTC/MEZO via Aurove Earn wrap → Id20, or **MUSD → Id20** (CL swap into campaign) |
| Creator allocate / claim | Campaign Id20 to `recipient` |
| Creator cash-out | **Id20 → MUSD** (CL swap in Claims UI) |

Do not describe MUSD as the on-chain claim asset.

## Flows

### 1. Cash-out (Id20 → MUSD)

After a successful `claim(recipient)`, the Claims surface can swap claimed Id20 to MUSD:

- Implementation: `src/lib/campaigns/cashOutSteps.ts`, routes in `src/lib/markets/clSwap.ts` (`cashOutRouteForMarket`)
- Default slippage: `CASH_OUT_SLIPPAGE_BPS` (1%)
- UI: `/app/claims` — “cash out to MUSD”

Rough routes (env-dependent; see `clSwap.ts`):

- `avBTCm` → MUSD (direct CL path where configured)
- `avMEZOm` → avBTCm → MUSD (multi-hop where configured)

### 2. Donate with MUSD (MUSD → campaign Id20)

Sponsors and supporters can fund **unallocated yield** by swapping MUSD into the campaign as Id20 (`recipient = campaign`):

- Implementation: `src/lib/campaigns/donateSteps.ts` (`DonateAsset = "MUSD"`)
- Routes: `donateMusdRouteForMarket` (reverse of cash-out paths)
- UI: campaign **Sponsor or donate** drawer (including Growth `/app/growth`)

Donated Id20 raises `accruedYield` / `unallocatedYield` and is **not** withdrawable as principal. See contracts trust boundary in [`contracts/README.md`](../../contracts/README.md#product-trust-boundaries).

### 3. Deposit with MUSD (MUSD → Id20 → mPOS)

Optional sponsor path: swap MUSD to Id20 in the wallet, then `Campaign.deposit` for mPOS. Implementation: `src/lib/campaigns/depositSteps.ts`.

## Related docs

- Donate / deposit asset matrix: [`storage.md`](./storage.md)
- Landing copy rules (Id20 claim ≠ MUSD payout): [`landing_copy.md`](./landing_copy.md)
- Ignition demo evidence: [`../../docs/ignition/demo-checklist.md`](../../docs/ignition/demo-checklist.md)
