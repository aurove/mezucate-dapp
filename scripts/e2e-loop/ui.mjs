import { chromium } from "playwright";
import { createPublicClient, http, parseAbi } from "viem";
import { ADDR, recordIssue, recordOk, sleep, statePath } from "./lib.mjs";
import { namedPickerLabel } from "./wallets.mjs";
import { syncEventIndex } from "./index.mjs";

const factoryAbi = parseAbi([
  "function campaignsCount(address id20) view returns (uint256)",
  "function campaignAt(address id20, uint256 i) view returns (address)",
]);

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export async function launchBrowser(headed) {
  return chromium.launch({ headless: !headed });
}

async function shot(page, name) {
  const path = statePath(`shots/${Date.now()}-${name}.png`);
  await page.screenshot({ path, fullPage: true }).catch(() => {});
  return path;
}

async function visibleButtons(page) {
  const buttons = await page.locator("button").allTextContents().catch(() => []);
  return buttons.map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 40);
}

export async function withActor(browser, opts, wallet, clockOffsetMs, fn) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
  });
  await context.addInitScript(
    ({ pk }) => {
      window.localStorage.setItem("burnerWallet.pk", pk);
      window.localStorage.setItem(
        "mz_consent",
        JSON.stringify({
          v: 1,
          analytics: false,
          ts: new Date().toISOString(),
          source: "banner",
        }),
      );
    },
    { pk: wallet.privateKey },
  );
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") pageErrors.push(msg.text());
  });
  try {
    const result = await fn(page);
    const interesting = pageErrors.filter(
      (msg) => !/Date\.now\(\)|blocking-prerender-current-time/i.test(msg),
    );
    if (interesting.length) {
      recordIssue({
        kind: "ui-console",
        message: `${wallet.label} page errors`,
        errors: interesting.slice(0, 8),
      });
    }
    return result;
  } catch (error) {
    const screenshot = await shot(page, `${wallet.role}-fail`);
    recordIssue({
      kind: "ui",
      message: `${wallet.label} ${error.message}`,
      url: page.url(),
      screenshot,
      buttons: await visibleButtons(page),
    });
    throw error;
  } finally {
    await context.close();
  }
}

async function dismissChrome(page) {
  const reject = page.getByRole("button", { name: /Reject analytics/i });
  try {
    await reject.first().waitFor({ state: "visible", timeout: 2_500 });
    await reject.first().click();
    await reject.first().waitFor({ state: "hidden", timeout: 5_000 }).catch(() => {});
  } catch {
    // Banner already dismissed or never shown.
  }
  const overlay = page.locator("nextjs-portal");
  if (await overlay.count()) {
    await page.keyboard.press("Escape").catch(() => {});
  }
}

async function goto(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await dismissChrome(page);
}

async function waitForWalletChip(page, wallet, timeout = 20_000) {
  const short = wallet.address.slice(2, 6).toLowerCase();
  await page.waitForFunction(
    (needle) => {
      const chip = document.querySelector('button[aria-controls="user-drawer"]');
      return Boolean(chip && chip.textContent?.toLowerCase().includes(needle));
    },
    short,
    { timeout },
  );
}

async function openDrawer(page) {
  const chip = page.locator('button[aria-controls="user-drawer"]');
  await chip.waitFor({ timeout: 20_000 });
  const expanded = await chip.getAttribute("aria-expanded");
  if (expanded !== "true") await chip.click();
  await page.locator("#user-drawer").waitFor({ timeout: 10_000 });
}

async function closeDrawer(page) {
  const close = page.getByRole("button", { name: /Close account drawer/i });
  if (await close.isVisible().catch(() => false)) {
    await close.click();
    await sleep(300);
  } else {
    await page.keyboard.press("Escape").catch(() => {});
  }
}

export async function connectWallet(page, opts, wallet) {
  await goto(page, `${opts.base}/app/discover`);
  await sleep(800);
  const chipText = (
    await page.locator('button[aria-controls="user-drawer"]').innerText().catch(() => "")
  ).toLowerCase();
  const short = wallet.address.slice(2, 6).toLowerCase();
  if (chipText.includes(short) || chipText.includes(wallet.address.slice(0, 6).toLowerCase())) {
    return;
  }
  await openDrawer(page);
  const named = namedPickerLabel(wallet);
  if (named) {
    const btn = page.getByRole("button", { name: new RegExp(`^${named}\\b`, "i") });
    if (await btn.count()) {
      await btn.first().click();
      await sleep(1200);
      await closeDrawer(page);
      return;
    }
  }
  // Extra roster wallets: pk is already in localStorage; reconnect by toggling burner.
  const connected = await page
    .locator('button[aria-controls="user-drawer"]')
    .innerText()
    .catch(() => "");
  if (!connected.toLowerCase().includes(wallet.address.slice(2, 6).toLowerCase())) {
    // Force a reconnect cycle: disconnect if needed, then reload with seeded pk.
    const disconnect = page.getByRole("button", { name: /Disconnect/i });
    if (await disconnect.isVisible().catch(() => false)) {
      await disconnect.click();
      await sleep(500);
    }
    await page.evaluate((pk) => {
      window.localStorage.setItem("burnerWallet.pk", pk);
    }, wallet.privateKey);
    await page.reload({ waitUntil: "domcontentloaded" });
    await dismissChrome(page);
    await sleep(1200);
  }
  await closeDrawer(page);
  try {
    await waitForWalletChip(page, wallet);
  } catch {
    throw new Error(`Wallet ${wallet.label} did not connect (${wallet.address})`);
  }
}

async function readStatuses(page) {
  const statuses = page.locator('[role="status"]');
  const count = await statuses.count();
  const rows = [];
  for (let i = 0; i < count; i += 1) {
    rows.push((await statuses.nth(i).innerText()).replace(/\s+/g, " ").trim());
  }
  return rows;
}

function toastError(text) {
  return /^error\b/i.test(text) || /transaction failed|reverted/i.test(text);
}

async function dismissToasts(page) {
  const closes = page.getByRole("button", { name: "Close notification" });
  const count = await closes.count();
  for (let i = count - 1; i >= 0; i -= 1) {
    await closes.nth(i).click({ timeout: 1_000 }).catch(() => {});
  }
}

async function waitToast(page, pattern, timeout = 120_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const text of await readStatuses(page)) {
      if (toastError(text)) throw new Error(`Toast error: ${text}`);
      if (/^success\b/i.test(text) && pattern.test(text)) return text;
    }
    await sleep(300);
  }
  throw new Error(`Timed out waiting for success toast ${pattern}`);
}

async function waitFlowSettled(page, timeout = 180_000) {
  const deadline = Date.now() + timeout;
  let sawSuccess = false;
  let quietSince = 0;
  while (Date.now() < deadline) {
    const rows = await readStatuses(page);
    let pending = false;
    for (const text of rows) {
      if (toastError(text)) throw new Error(`Toast error: ${text}`);
      if (/^pending\b/i.test(text)) pending = true;
      if (/^success\b/i.test(text) && /Transaction confirmed/i.test(text)) {
        sawSuccess = true;
      }
    }
    if (pending) {
      quietSince = 0;
    } else if (sawSuccess) {
      if (!quietSince) quietSince = Date.now();
      // Approve confirms before the real deposit/donate starts. Stay until
      // no follow-up pending toast appears.
      if (Date.now() - quietSince >= 2_500) return;
    }
    await sleep(300);
  }
  throw new Error("Timed out waiting for the transaction flow to settle");
}

function chainClient(opts) {
  return createPublicClient({
    chain: {
      id: 31611,
      name: "Mezo Testnet",
      nativeCurrency: { name: "BTC", symbol: "BTC", decimals: 18 },
      rpcUrls: { default: { http: [opts.rpc] } },
    },
    transport: http(opts.rpc),
  });
}

const campaignReadAbi = parseAbi([
  "function totalPrincipal() view returns (uint256)",
  "function id20() view returns (address)",
]);
const balanceAbi = parseAbi(["function balanceOf(address) view returns (uint256)"]);

async function campaignPrincipal(opts, campaign) {
  return chainClient(opts).readContract({
    address: campaign,
    abi: campaignReadAbi,
    functionName: "totalPrincipal",
  });
}

async function campaignId20Balance(opts, campaign) {
  const client = chainClient(opts);
  const id20 = await client.readContract({
    address: campaign,
    abi: campaignReadAbi,
    functionName: "id20",
  });
  return client.readContract({
    address: id20,
    abi: balanceAbi,
    functionName: "balanceOf",
    args: [campaign],
  });
}

async function clickFlow(page, name) {
  await dismissToasts(page);
  const btn = page.getByRole("button", { name });
  await btn.first().waitFor({ timeout: 20_000 });
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline && (await btn.first().isDisabled())) {
    await sleep(400);
  }
  if (await btn.first().isDisabled()) {
    throw new Error(`Button disabled: ${name}`);
  }
  try {
    await btn.first().click({ timeout: 8_000 });
  } catch (error) {
    await dismissToasts(page);
    await btn.first().click({ timeout: 8_000, force: true });
  }
}

export async function launchCampaign(page, opts, wallet, { name, marketLabel }) {
  await connectWallet(page, opts, wallet);
  await goto(page, `${opts.base}/app/campaigns/new`);
  await page.getByRole("heading", { name: /Launch a UGC campaign/i }).waitFor({ timeout: 30_000 });
  await waitForWalletChip(page, wallet);
  const brand = page.locator("input[disabled][readonly]").first();
  await brand.waitFor({ timeout: 20_000 });
  await page.waitForFunction(
    (addr) => {
      const inputs = [...document.querySelectorAll("input[disabled][readonly]")];
      return inputs.some((el) =>
        (el.value || "").toLowerCase().includes(addr.slice(2, 8).toLowerCase()),
      );
    },
    wallet.address,
    { timeout: 20_000 },
  );
  await page.getByLabel(/Campaign name/i).fill(name);
  const market = page.locator("select").first();
  if (await market.count()) {
    const options = await market.locator("option").allTextContents();
    const match = options.find((o) => o.includes(marketLabel));
    if (match) await market.selectOption({ label: match });
  }
  await dismissChrome(page);
  const putWait = page.waitForResponse(
    (res) =>
      res.request().method() === "PUT" &&
      /\/api\/campaigns\/0x[a-fA-F0-9]{40}/.test(res.url()) &&
      res.ok(),
    { timeout: 120_000 },
  );
  await clickFlow(page, /^Launch campaign$/i);
  await waitToast(page, /Campaign deployed|Campaign ready|Transaction confirmed|launched/i);
  const put = await putWait.catch(() => null);
  const fromPut = put?.url().match(/0x[a-fA-F0-9]{40}/)?.[0] ?? null;
  await page.waitForURL(/\/app\/campaigns/, { timeout: 20_000 }).catch(() => {});
  recordOk("ui", `${wallet.label} launched ${name}`, fromPut ? { address: fromPut } : undefined);
  return fromPut;
}

async function campaignName(opts, address) {
  const res = await fetch(`${opts.base}/api/campaigns/${address}?chainId=31611`);
  if (!res.ok) return "";
  const json = await res.json();
  return json.campaign?.name || json.name || "";
}

async function findOnFactory(opts, name) {
  const client = createPublicClient({ transport: http(opts.rpc) });
  for (const id20 of [ADDR.avBTCm, ADDR.avMEZOm]) {
    const count = Number(
      await client.readContract({
        address: ADDR.factory,
        abi: factoryAbi,
        functionName: "campaignsCount",
        args: [id20],
      }),
    );
    for (let i = count - 1; i >= 0 && i >= count - 12; i -= 1) {
      const address = await client.readContract({
        address: ADDR.factory,
        abi: factoryAbi,
        functionName: "campaignAt",
        args: [id20, BigInt(i)],
      });
      if ((await campaignName(opts, address)) === name) return address;
    }
  }
  return null;
}

export async function findCampaignAddress(opts, name) {
  await syncEventIndex(opts);
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const res = await fetch(`${opts.base}/api/campaigns?chainId=31611`);
    const json = await res.json();
    const rows = json.campaigns || [];
    const hit = rows.find((c) => (c.name || "") === name);
    if (hit?.address) return hit.address;
    const onChain = await findOnFactory(opts, name);
    if (onChain) return onChain;
    await sleep(1500);
  }
  return findOnFactory(opts, name);
}

async function openCampaign(page, opts, address) {
  await goto(page, `${opts.base}/app/campaigns/${address}`);
  await page.getByRole("toolbar", { name: /Campaign actions/i }).waitFor({ timeout: 30_000 });
}

async function openCampaignAction(page, label) {
  const toolbar = page.getByRole("toolbar", { name: /Campaign actions/i });
  await toolbar.getByRole("button", { name: new RegExp(label, "i") }).click();
  await page.getByRole("dialog").waitFor({ timeout: 15_000 });
}

export async function sponsorDeposit(page, opts, wallet, campaign, amount, assetLabel) {
  await connectWallet(page, opts, wallet);
  await openCampaign(page, opts, campaign);
  await openCampaignAction(page, "Sponsor");
  await page.getByRole("tab", { name: /^Deposit$/i }).click();
  if (assetLabel) {
    await page.getByRole("group", { name: /Deposit asset/i }).getByRole("button", { name: assetLabel, exact: true }).click();
  }
  await page.getByLabel(/Deposit amount/i).fill(String(amount));
  const before = await campaignPrincipal(opts, campaign);
  await clickFlow(page, /^Deposit$/i);
  await waitFlowSettled(page);
  const after = await campaignPrincipal(opts, campaign);
  if (after <= before) {
    throw new Error(
      `Deposit did not increase principal on ${campaign} (${before} -> ${after})`,
    );
  }
  recordOk("ui", `${wallet.label} deposited ${amount} ${assetLabel || "Id20"} into ${campaign}`, {
    principalBefore: before.toString(),
    principalAfter: after.toString(),
  });
}

export async function donorDonate(page, opts, wallet, campaign, amount, assetLabel) {
  await connectWallet(page, opts, wallet);
  await openCampaign(page, opts, campaign);
  await openCampaignAction(page, "Sponsor");
  await page.getByRole("tab", { name: /^Donate$/i }).click();
  if (assetLabel) {
    await page.getByRole("group", { name: /Donate asset/i }).getByRole("button", { name: assetLabel, exact: true }).click();
  }
  await page.getByLabel(/Donate amount/i).fill(String(amount));
  const before = await campaignId20Balance(opts, campaign);
  await clickFlow(page, /^Donate$/i);
  await waitFlowSettled(page);
  const after = await campaignId20Balance(opts, campaign);
  if (after <= before) {
    throw new Error(
      `Donate did not increase campaign Id20 balance on ${campaign} (${before} -> ${after})`,
    );
  }
  recordOk("ui", `${wallet.label} donated ${amount} ${assetLabel || "Id20"} to ${campaign}`, {
    balanceBefore: before.toString(),
    balanceAfter: after.toString(),
  });
}

export async function submitProof(page, opts, wallet, campaign, title) {
  await connectWallet(page, opts, wallet);
  await openCampaign(page, opts, campaign);
  await openCampaignAction(page, "Proofs");
  const already = page.getByText(/already submitted for proof week/i);
  if (await already.isVisible().catch(() => false)) {
    recordOk("ui", `${wallet.label} already proved ${campaign}`);
    return;
  }
  await page.getByPlaceholder(/What content did you publish/i).fill(title);
  await page.getByPlaceholder(/Short note for the brand/i).fill("E2E proof from burner contributor");
  await page.getByPlaceholder(/TikTok, X, YouTube/i).fill("https://x.com/Mezucate/status/1");
  await clickFlow(page, /Submit this week/i);
  await waitToast(page, /Proof submitted|submitted/i, 60_000);
  recordOk("ui", `${wallet.label} submitted proof on ${campaign}`);
}

export async function creatorAllocate(page, opts, wallet, campaign) {
  await connectWallet(page, opts, wallet);
  await openCampaign(page, opts, campaign);
  await openCampaignAction(page, "Brand");
  await dismissToasts(page);
  const pull = page.getByRole("button", { name: /Pull gauge rewards/i });
  if (await pull.isVisible().catch(() => false)) {
    if (!(await pull.isDisabled().catch(() => true))) {
      await pull.click();
      await waitToast(page, /Transaction confirmed|reward|No gauge/i, 90_000).catch(() => {});
      await dismissToasts(page);
    }
  }
  const none = page.getByText(/No proofs were submitted/i);
  if (await none.isVisible().catch(() => false)) {
    recordIssue({
      kind: "allocate",
      message: `No last-week proofs visible for ${campaign}`,
    });
    return false;
  }
  const boxes = page.locator('input[type="checkbox"]');
  const count = await boxes.count();
  if (count === 0) {
    recordIssue({
      kind: "allocate",
      message: `No proof checkboxes for ${campaign}`,
    });
    return false;
  }
  await dismissToasts(page);
  for (let i = 0; i < count; i += 1) {
    const box = boxes.nth(i);
    if (!(await box.isChecked()) && !(await box.isDisabled())) {
      try {
        await box.check({ timeout: 8_000 });
      } catch {
        await dismissToasts(page);
        await box.check({ timeout: 8_000, force: true });
      }
    }
  }
  await clickFlow(page, /Continue · set percentages/i);
  const equal = page.getByRole("button", { name: /^Equal split$/i });
  if (await equal.isVisible().catch(() => false)) {
    await equal.click();
  }
  await clickFlow(page, /Review & submit/i);
  await clickFlow(page, /Publish and settle rewards|Allocate unallocated yield/i);
  await waitFlowSettled(page, 180_000);
  recordOk("ui", `${wallet.label} published rewards for ${campaign}`);
  return true;
}

export async function claimRewards(page, opts, wallet, campaign) {
  await connectWallet(page, opts, wallet);
  await goto(page, `${opts.base}/app/campaigns/${campaign}/claim`);
  await sleep(1000);
  const claimBtn = page.getByRole("button", { name: /Claim rewards|Claim accumulated/i });
  if (!(await claimBtn.count())) {
    await goto(page, `${opts.base}/app/claims`);
  }
  const btn = page.getByRole("button", { name: /Claim rewards|Claim accumulated|Claim /i }).first();
  if (await btn.isVisible().catch(() => false) && !(await btn.isDisabled().catch(() => true))) {
    await btn.click();
    await waitToast(page, /Transaction confirmed|Claim/i, 120_000);
    recordOk("ui", `${wallet.label} claimed on ${campaign}`);
    return true;
  }
  recordIssue({
    kind: "claim",
    message: `${wallet.label} had no claim button on ${campaign}`,
    buttons: await visibleButtons(page),
  });
  return false;
}

export async function smokePages(page, opts) {
  for (const path of ["/", "/app/discover", "/app/campaigns", "/app/claims", "/app/growth"]) {
    const res = await page.goto(`${opts.base}${path}`, {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    });
    const status = res?.status() ?? 0;
    if (status >= 400) {
      recordIssue({ kind: "http", message: `${path} returned ${status}` });
    } else {
      recordOk("http", `${path} ${status}`);
    }
  }
}

export { WEEK_MS };
