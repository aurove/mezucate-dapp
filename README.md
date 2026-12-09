# Mezucate dapp

Next.js app for Mezucate — yield-funded community marketing on Mezo.

Nested under [`aurove/mezucate`](https://github.com/aurove/mezucate) as the `dapp` submodule (same pattern as `contracts` → `mezucate-contracts`).

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS v4
- Brand tokens from `mezucate/designs` (cream / forest / sage / tan)

## Develop

```bash
pnpm install --ignore-workspace
pnpm dev
```

Use `--ignore-workspace` when this repo is nested under the aurove monorepo so pnpm does not treat it as the root `dapp` workspace package.

App: [http://127.0.0.1:3002](http://127.0.0.1:3002)

## Landing

The `/` route is the marketing landing (Epic Social–inspired hero constellation + manifesto sections). Copy source: `docs/landing_copy.md`. Brand assets: `public/brand/`.

## Auth (Matchbox ID)

Users sign in with [Matchbox ID](https://id.matchbox.markets) (OIDC authorization code + PKCE S256). Identity key is `wallet_address` (pairwise `sub` differs per app/environment). Default scopes are `openid` and `wallet`. Add `discord:id` via `MATCHBOX_SCOPES` only after Matchbox approves it for the client (unapproved scopes return `invalid_scope` and abort authorize).

Scaffold follows aurove root `docs/id.matchbox.md` and `@matchbox-dev/sdk/oidc` `1.0.0-beta.3`.

| Route | Role |
| --- | --- |
| `GET /api/auth/login` | Start authorize redirect |
| `GET /api/auth/callback` | Code exchange, verify ID token, seal session |
| `GET /api/auth/logout` | Revoke refresh token + clear cookie |
| `GET /api/auth/session` | Public `{ authenticated, user, configured }` |
| `/privacy` | Privacy policy URL for Matchbox app Settings |

### Setup

1. Create an app at [developer.matchbox.markets](https://developer.matchbox.markets) (test = Matsnet, live = mainnet).
2. Settings → privacy policy URL: `https://mezucate.vercel.app/privacy` (and local if needed).
3. OAuth tab → redirect URIs (exact):
   - `http://127.0.0.1:3002/api/auth/callback`
   - `https://mezucate.vercel.app/api/auth/callback`
4. Client secrets tab: create a secret **or** switch to **Public · PKCE**.
5. Scopes on the Matchbox OAuth tab: enable `openid` and `wallet` first. For Discord, mark `discord:id` Optional, Save, Submit for review — keep Mezucate on `openid,wallet` until approval, then set `MATCHBOX_SCOPES=openid,wallet,discord:id`.
6. Copy `.env.example` → `.env.local` and set:

```bash
MATCHBOX_CLIENT_ID=mbx_…
MATCHBOX_CLIENT_SECRET=…   # omit for Public · PKCE
AUTH_SESSION_SECRET=$(openssl rand -base64 32)
NEXT_PUBLIC_APP_URL=http://127.0.0.1:3002
```

7. On Vercel (eldra / mezucate), set the same vars for Production (and Preview if you use preview redirects). Use the live environment client id when pointing at mainnet users.

Header **Log in** / **Get started** call `/api/auth/login`. After callback, the sealed `mz_session` cookie drives `AuthProvider`. Authenticated **Get started** goes to `/app/campaigns`.

## App shell (`/app`)

Responsive product shell (Doop IA: Campaigns · Discover · Claims · Settings):

- Desktop: collapsible left sidebar + topbar user chip
- Mobile: bottom tab bar + topbar user chip
- Right **User drawer** (account chip): Matchbox ID session (sign in / log out) + wagmi wallet connect / disconnect / network switch / personal_sign verify
- Routes: `/app` → `/app/campaigns`, plus `/app/discover`, `/app/claims`, `/app/settings` (placeholder bodies for now)

Wallet deps: `wagmi` + `viem` + `@tanstack/react-query`. Optional `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` enables WalletConnect QR; injected browser wallet works without it. Chain via `NEXT_PUBLIC_MEZO_ENV=mainnet|testnet` (default mainnet).

## Deploy (Vercel)

- Team: **eldra** (`eldra-efc19f6f`)
- Project: **mezucate**
- Production: [https://mezucate.vercel.app](https://mezucate.vercel.app)

CLI deploy from this directory (linked via `.vercel/`):

```bash
vercel deploy --prod --yes --scope eldra-efc19f6f
```

Git auto-deploys need the Vercel GitHub App on org `aurove` to include `mezucate-dapp` (installation is “selected repos” only). An org owner must add the repo at GitHub → Organization settings → GitHub Apps → Vercel → Repository access.

## Submodule workflow

1. Commit and push in this repo (`mezucate-dapp`).
2. In `mezucate`, bump the `dapp` submodule pointer and commit.
3. In the parent aurove monorepo, bump the `mezucate` submodule pointer.
