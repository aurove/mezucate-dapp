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
