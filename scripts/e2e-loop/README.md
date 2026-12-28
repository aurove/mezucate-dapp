# Mezucate long-running e2e loop

Playwright + burner wallets against the local dapp and Matsnet Anvil fork.

## Prerequisites

- Dapp: `http://127.0.0.1:3002` (`pnpm dev` in `mezucate/dapp`)
- Anvil Matsnet fork: `http://127.0.0.1:8545` (chain id 31611)
- Dapp env `NEXT_PUBLIC_MEZO_TESTNET_RPC_HTTP=http://127.0.0.1:8545`
- Local Postgres (`DATABASE_URL`) so proofs and campaign metadata persist

## Run

```bash
cd mezucate/dapp
node scripts/e2e-loop/run.mjs
```

The process keeps going until you stop it:

```bash
# Ctrl+C in the runner terminal, or:
touch /tmp/mezucate-e2e-loop/STOP
```

Useful flags: `--headed`, `--rounds 2`, `--base http://127.0.0.1:3002`, `--rpc http://127.0.0.1:8545`.

## What each round does

1. Health-check the dapp and fork RPC.
2. Install BTC/MEZO ERC-20 shims on the Anvil fork if precompile `balanceOf` reverts, then fund multiple creator / sponsor / donor / contributor burners with gas, BTC, MEZO, MUSD, avBTCm, and avMEZOm.
3. Run Aurove fork actions: CL swaps, CL liquidity mints, periodic `pnpm ops manage claim-rebases testnet --exec`.
4. Catch up the dapp event index against the fork RPC (`scripts/sync-event-index.mjs`) so newly created campaigns appear in `/api/campaigns`.
5. Drive the UI with Playwright:
   - three creators launch campaigns
   - sponsors deposit Id20 principal
   - donors donate Id20, MUSD, or BTC/MEZO Earn-wrap
   - three contributors submit proofs
   - chain time jumps one week and extra blocks are mined
   - `pnpm ops manage claim-rebases testnet --id20-only --exec` moves available sink rewards into the Id20 gauges
   - creators pull gauge rewards and publish Merkle rounds
   - contributors claim
6. Treat a deposit or donation as successful only after the transaction flow settles and the campaign principal or Id20 balance increases on the fork.
7. Log successes to `ok.jsonl` and keep going after failures (`issues.jsonl`, screenshots under `shots/`).

`claim-rebases` is allowed up to 15 minutes. A timeout kills the whole ops process group so a leftover claim cannot race the next round.

State directory: `/tmp/mezucate-e2e-loop` (`run.log`, `issues.jsonl`, `ok.jsonl`, `state.json`, `pid`).
