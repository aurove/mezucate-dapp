/**
 * Verify /app/campaigns lists on-chain campaigns for seeded burner creator.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { privateKeyToAccount } from "viem/accounts";

const __dirname = dirname(fileURLToPath(import.meta.url));
// script lives in /tmp; dapp is known path
const dappRoot = "/Users/chimezielevi/Desktop/hackathons/mezo-hackathon/aurove/mezucate/dapp";
const contractsEnv = resolve(dappRoot, "../contracts/.env");
const BASE = "http://127.0.0.1:3002";

function loadEnvKey(path, key) {
  const text = readFileSync(path, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const i = trimmed.indexOf("=");
    if (i < 0) continue;
    if (trimmed.slice(0, i) === key) {
      return trimmed.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    }
  }
  return null;
}

const pkRaw = loadEnvKey(contractsEnv, "TESTNET_PRIVATE_KEY");
const privateKey = pkRaw.startsWith("0x") ? pkRaw : `0x${pkRaw}`;
const account = privateKeyToAccount(privateKey);
console.log("creator", account.address);

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();

try {
  await page.addInitScript((pk) => {
    window.localStorage.setItem("burnerWallet.pk", pk);
  }, privateKey);

  await page.goto(`${BASE}/app/campaigns`, { waitUntil: "domcontentloaded", timeout: 60_000 });

  // Connect if needed
  const connect = page.getByRole("button", { name: /^Connect wallet$/i });
  if (await connect.isVisible().catch(() => false)) {
    await connect.click();
    await page.getByRole("button", { name: /Burner wallet/i }).click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(800);
  }

  // Wait for list or empty
  await page.waitForTimeout(2000);
  const scanning = page.getByText(/Scanning CampaignCreated/i);
  if (await scanning.isVisible().catch(() => false)) {
    await scanning.waitFor({ state: "hidden", timeout: 60_000 });
  }

  // Stats should show count
  const yourCampaigns = page.getByText("Your campaigns").first();
  await yourCampaigns.waitFor({ timeout: 15_000 });

  // Expect at least one short address from known campaigns
  const row = page.locator('a[href^="/app/campaigns/0x"]').first();
  await row.waitFor({ timeout: 60_000 });
  const hrefs = await page.locator('a[href^="/app/campaigns/0x"]').evaluateAll((els) =>
    els.map((e) => e.getAttribute("href")),
  );
  console.log("listed", hrefs.length, hrefs);

  // Stat value near "Your campaigns"
  const bodyText = await page.locator("main").innerText();
  console.log("--- main excerpt ---");
  console.log(bodyText.slice(0, 500).replace(/\s+/g, " "));

  if (hrefs.length < 1) throw new Error("Expected at least one campaign row");
  // Known creator has 3 on testnet
  if (hrefs.length < 3) {
    console.warn("WARN: expected 3 campaigns for this creator, got", hrefs.length);
  }

  // Open first detail
  await row.click();
  await page.waitForURL(/\/app\/campaigns\/0x/i, { timeout: 15_000 });
  await page
    .getByRole("heading", { level: 2 })
    .first()
    .waitFor({ timeout: 30_000 });
  console.log("detail URL", page.url());
  console.log("PASS");
} catch (err) {
  await page.screenshot({ path: "/tmp/mezucate-campaigns-list-fail.png", fullPage: true }).catch(() => {});
  console.error("FAIL", err.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
