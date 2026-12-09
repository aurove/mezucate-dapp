/**
 * Playwright e2e: connect burner (seeded with TESTNET_PRIVATE_KEY) and
 * deploy a campaign via TransactionFlowButton + toaster on Mezo testnet.
 *
 * Usage (dev server on :3002):
 *   node scripts/e2e-create-campaign.mjs
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { privateKeyToAccount } from "viem/accounts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dappRoot = resolve(__dirname, "..");
const contractsEnv = resolve(dappRoot, "../contracts/.env");
const BASE = process.env.MZ_E2E_BASE ?? "http://127.0.0.1:3002";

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
if (!pkRaw) {
  console.error("Missing TESTNET_PRIVATE_KEY in mezucate/contracts/.env");
  process.exit(1);
}
const privateKey = pkRaw.startsWith("0x") ? pkRaw : `0x${pkRaw}`;
const account = privateKeyToAccount(privateKey);
console.log("Burner seed address:", account.address);

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
});
const page = await context.newPage();

page.on("console", (msg) => {
  if (msg.type() === "error") console.log("[browser:error]", msg.text());
});
page.on("pageerror", (err) => console.log("[pageerror]", err.message));

try {
  await page.addInitScript((pk) => {
    window.localStorage.setItem("burnerWallet.pk", pk);
  }, privateKey);

  console.log("→ open /app/campaigns/new");
  await page.goto(`${BASE}/app/campaigns/new`, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });

  await page.getByRole("heading", { name: /Launch a campaign/i }).waitFor({
    timeout: 30_000,
  });

  const primaryBtn = page.getByRole("button", {
    name: /Connect wallet|Deploy campaign|Switch to/i,
  });
  await primaryBtn.waitFor({ timeout: 30_000 });

  let label = (await primaryBtn.innerText()).trim();
  console.log("→ primary button:", label);

  if (/Connect wallet/i.test(label)) {
    console.log("→ open drawer via Connect wallet");
    await primaryBtn.click();
    const burnerBtn = page.getByRole("button", { name: /Burner wallet/i });
    await burnerBtn.waitFor({ timeout: 15_000 });
    console.log("→ connect Burner wallet");
    await burnerBtn.click();
    await page
      .getByRole("button", { name: /^Deploy campaign$/i })
      .waitFor({ timeout: 30_000 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
  } else if (/Switch to/i.test(label)) {
    console.log("→ wrong network, opening drawer to switch");
    await primaryBtn.click();
    const switchBtn = page.getByRole("button", { name: /Switch to Mezo/i });
    await switchBtn.waitFor({ timeout: 10_000 });
    await switchBtn.click();
    await page
      .getByRole("button", { name: /^Deploy campaign$/i })
      .waitFor({ timeout: 30_000 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
  } else {
    // Already connected (reconnectOnMount + seeded burner pk).
    console.log("→ already connected");
  }

  // Ensure creator field shows the seeded address
  const creator = page.locator('input[disabled][readonly]');
  await creator.waitFor({ timeout: 10_000 }).catch(() => {});
  const creatorVal = await creator.inputValue().catch(() => "");
  console.log("→ creator field:", creatorVal || "(empty)");

  if (!/0x/i.test(creatorVal)) {
    // Force connect via user chip
    console.log("→ forcing connect via account chip");
    await page.getByRole("button", { name: /Account|Connect|0x/i }).first().click();
    const burnerBtn = page.getByRole("button", { name: /Burner wallet/i });
    await burnerBtn.waitFor({ timeout: 15_000 });
    await burnerBtn.click();
    await page.waitForTimeout(1000);
    await page.keyboard.press("Escape");
  }

  const deploy = page.getByRole("button", { name: /^Deploy campaign$/i });
  await deploy.waitFor({ timeout: 30_000 });
  console.log("→ clicking Deploy campaign");
  await deploy.click();

  // Toast lifecycle: pending then success
  const anyToast = page.locator('[role="status"]');
  await anyToast.first().waitFor({ timeout: 30_000 });
  console.log(
    "→ first toast:",
    (await anyToast.first().innerText()).replace(/\s+/g, " ").trim(),
  );

  const successToast = page.locator('[role="status"]').filter({
    hasText: /Campaign deployed|Campaign ready|Transaction confirmed|confirmed/i,
  });
  await successToast.first().waitFor({ timeout: 120_000 });
  console.log(
    "→ success toast:",
    (await successToast.first().innerText()).replace(/\s+/g, " ").trim(),
  );

  const deployedLine = page.locator("text=/Deployed · 0x/i");
  const sawDeployed = await deployedLine
    .waitFor({ timeout: 8_000 })
    .then(() => true)
    .catch(() => false);
  if (sawDeployed) {
    console.log("→", (await deployedLine.innerText()).trim());
  }

  await page
    .waitForURL(/\/app\/campaigns\/?$/, { timeout: 15_000 })
    .catch(() => {});
  console.log("→ final URL:", page.url());
  console.log("PASS: campaign create + notification flow ok");
} catch (err) {
  const shot = resolve("/tmp", "mezucate-e2e-create-fail.png");
  await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
  console.error("FAIL:", err.message);
  console.error("Screenshot:", shot);
  // Dump visible buttons for debug
  const buttons = await page.locator("button").allTextContents().catch(() => []);
  console.error(
    "Buttons:",
    buttons.map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 30),
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
