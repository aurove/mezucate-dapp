#!/usr/bin/env node
/**
 * Long-running Mezucate e2e loop against the local dapp + Matsnet Anvil fork.
 *
 *   cd mezucate/dapp && node scripts/e2e-loop/run.mjs
 *
 * Stop with Ctrl+C, or: touch /tmp/mezucate-e2e-loop/STOP
 */
import { writeFileSync } from "node:fs";
import {
  ensureStateDir,
  logLine,
  parseArgs,
  recordIssue,
  recordOk,
  shouldStop,
  sleep,
  statePath,
  writeJson,
} from "./lib.mjs";
import { fundAll } from "./fund.mjs";
import {
  advanceChain,
  advanceWeek,
  chainSnapshot,
  harvestId20,
  pullCampaignGauges,
  runAuroveTick,
} from "./aurove.mjs";
import {
  claimRewards,
  creatorAllocate,
  donorDonate,
  findCampaignAddress,
  launchBrowser,
  launchCampaign,
  smokePages,
  sponsorDeposit,
  submitProof,
  WEEK_MS,
  withActor,
} from "./ui.mjs";
import { syncEventIndex } from "./index.mjs";
import { walletsByRole } from "./wallets.mjs";

function printHelp() {
  console.log(`Usage:
  node scripts/e2e-loop/run.mjs [options]

Options:
  --base URL     Dapp origin (default http://127.0.0.1:3002)
  --rpc URL      Fork RPC (default http://127.0.0.1:8545)
  --headed       Show Chromium
  --rounds N     Stop after N rounds (default: run until STOP / Ctrl+C)
  --skip-ui      Only fund + Aurove ticks
  --help

State, logs, screenshots, and STOP live in /tmp/mezucate-e2e-loop
`);
}

async function health(opts) {
  const dapp = await fetch(opts.base, { redirect: "manual" }).catch((e) => ({
    ok: false,
    status: 0,
    error: e.message,
  }));
  if (!dapp.ok) {
    recordIssue({
      kind: "health",
      message: `Dapp ${opts.base} not healthy (${dapp.status || dapp.error})`,
    });
  }
  try {
    const snap = await chainSnapshot(opts);
    recordOk("health", "rpc ok", snap);
    return snap;
  } catch (error) {
    recordIssue({ kind: "health", message: `RPC ${opts.rpc} failed: ${error.message}` });
    return null;
  }
}

async function uiRound(browser, opts, round, state) {
  const creators = walletsByRole("creator");
  const sponsors = walletsByRole("sponsor");
  const donors = walletsByRole("donor");
  const contributors = walletsByRole("contributor");
  const created = [];

  for (let i = 0; i < creators.length; i += 1) {
    if (shouldStop()) return;
    const creator = creators[i];
    const marketLabel = i % 2 === 0 ? "avMEZOm" : "avBTCm";
    const name = `E2E r${round} ${creator.label} ${marketLabel}`;
    let launched = null;
    try {
      launched = await withActor(browser, opts, creator, 0, (page) =>
        launchCampaign(page, opts, creator, { name, marketLabel }),
      );
      await advanceChain(opts, 90, 1);
      await syncEventIndex(opts);
      const address = launched || (await findCampaignAddress(opts, name));
      if (!address) {
        recordIssue({ kind: "ui", message: `Created campaign not listed: ${name}` });
        continue;
      }
      created.push({ address, name, creator, marketLabel });
      recordOk("campaign", `Indexed ${name}`, { address });
    } catch (error) {
      recordIssue({
        kind: "create",
        message: `${creator.label} launch failed: ${error.message}`,
      });
    }
  }

  for (let i = 0; i < created.length; i += 1) {
    if (shouldStop()) return;
    const campaign = created[i];
    const sponsor = sponsors[i % sponsors.length];
    const donor = donors[i % donors.length];
    const id20Label = campaign.marketLabel;
    try {
      await withActor(browser, opts, sponsor, 0, (page) =>
        sponsorDeposit(
          page,
          opts,
          sponsor,
          campaign.address,
          campaign.marketLabel === "avBTCm" ? "0.1" : "20",
          id20Label,
        ),
      );
      await advanceChain(opts, 60, 1);
    } catch (error) {
      recordIssue({
        kind: "sponsor",
        message: `${sponsor.label} deposit failed: ${error.message}`,
        campaign: campaign.address,
      });
    }

    // MUSD rounds still give the last campaign a direct Id20 donation so
    // reward allocation and claims are exercised even if a swap fails.
    const donateAsset =
      round % 3 === 0
        ? id20Label
        : round % 3 === 1
          ? i === created.length - 1 && created.length > 1
            ? id20Label
            : "MUSD"
          : campaign.marketLabel === "avBTCm"
            ? "BTC"
            : "MEZO";
    const donateAmount =
      donateAsset === "BTC"
        ? "0.01"
        : donateAsset === "MUSD"
          ? "2"
          : donateAsset === "MEZO"
            ? "10"
            : campaign.marketLabel === "avBTCm"
              ? "0.05"
              : "10";
    try {
      await withActor(browser, opts, donor, 0, (page) =>
        donorDonate(page, opts, donor, campaign.address, donateAmount, donateAsset),
      );
      await advanceChain(opts, 60, 1);
    } catch (error) {
      recordIssue({
        kind: "donate",
        message: `${donor.label} donate ${donateAsset} failed: ${error.message}`,
        campaign: campaign.address,
      });
    }

    for (const contributor of contributors) {
      if (shouldStop()) return;
      try {
        await withActor(browser, opts, contributor, 0, (page) =>
          submitProof(
            page,
            opts,
            contributor,
            campaign.address,
            `${contributor.label} r${round} clip`,
          ),
        );
      } catch (error) {
        recordIssue({
          kind: "proof",
          message: `${contributor.label} proof failed: ${error.message}`,
          campaign: campaign.address,
        });
      }
    }
  }

  // Proofs submitted this wall-clock week are rewarded next week.
  // Warp the fork a week for Earn/gauge time, and shift the browser clock so
  // the creator panel treats this week's proofs as last week's.
  await advanceWeek(opts);
  await syncEventIndex(opts);
  try {
    await harvestId20(opts);
  } catch (error) {
    recordIssue({ kind: "yield", message: `Id20 harvest failed: ${error.message}` });
  }
  await pullCampaignGauges(
    opts,
    created.map((c) => c.address),
  );

  for (const campaign of created) {
    if (shouldStop()) return;
    try {
      await withActor(browser, opts, campaign.creator, WEEK_MS, (page) =>
        creatorAllocate(page, opts, campaign.creator, campaign.address),
      );
      await advanceChain(opts, 120, 1);
    } catch (error) {
      recordIssue({
        kind: "allocate",
        message: `${campaign.creator.label} allocate failed: ${error.message}`,
        campaign: campaign.address,
      });
    }
    for (const contributor of contributors) {
      if (shouldStop()) return;
      try {
        await withActor(browser, opts, contributor, WEEK_MS, (page) =>
          claimRewards(page, opts, contributor, campaign.address),
        );
      } catch (error) {
        recordIssue({
          kind: "claim",
          message: `${contributor.label} claim failed: ${error.message}`,
          campaign: campaign.address,
        });
      }
    }
  }

  state.campaigns = [...(state.campaigns || []), ...created.map((c) => c.address)].slice(-30);
  writeJson(statePath("state.json"), state);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  ensureStateDir();
  writeFileSync(statePath("pid"), String(process.pid));
  logLine("START", "Mezucate e2e loop starting", opts);

  const stop = () => {
    logLine("STOP", "Signal received, finishing current step");
    writeFileSync(statePath("STOP"), "1");
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  await health(opts);
  try {
    await fundAll(opts);
  } catch (error) {
    recordIssue({ kind: "fund", message: `Initial funding failed: ${error.message}` });
  }

  const browser = opts.skipUi ? null : await launchBrowser(opts.headed);
  if (browser) {
    const page = await browser.newPage();
    try {
      await smokePages(page, opts);
    } catch (error) {
      recordIssue({ kind: "http", message: `Smoke pages failed: ${error.message}` });
    } finally {
      await page.close();
    }
  }

  const state = { startedAt: new Date().toISOString(), rounds: 0, campaigns: [] };
  writeJson(statePath("state.json"), state);

  let round = 0;
  while (!shouldStop()) {
    round += 1;
    state.rounds = round;
    logLine("ROUND", `begin ${round}`);
    await health(opts);
    try {
      await fundAll(opts);
    } catch (error) {
      recordIssue({ kind: "fund", message: `Round ${round} funding failed: ${error.message}` });
    }
    try {
      await runAuroveTick(opts, round);
    } catch (error) {
      recordIssue({ kind: "aurove", message: `Aurove tick failed: ${error.message}` });
    }
    if (browser) {
      try {
        await uiRound(browser, opts, round, state);
      } catch (error) {
        recordIssue({ kind: "round", message: `UI round ${round} failed: ${error.message}` });
      }
    }
    writeJson(statePath("state.json"), { ...state, lastRoundAt: new Date().toISOString() });
    logLine("ROUND", `end ${round}`);
    if (opts.rounds > 0 && round >= opts.rounds) break;
    await sleep(5_000);
  }

  if (browser) await browser.close();
  logLine("EXIT", `Loop stopped after ${round} rounds`);
}

main().catch((error) => {
  recordIssue({ kind: "fatal", message: error.stack || error.message });
  process.exitCode = 1;
});
