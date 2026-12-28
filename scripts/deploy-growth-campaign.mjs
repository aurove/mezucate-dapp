/**
 * Deploy a fresh avMEZOm Growth Campaign and register it as the special campaign.
 *
 * - Creates via CampaignFactory on the target chain
 * - Registers growth_campaigns (creator = deployer / on-chain creator)
 * - Ends any previous active growth row on that chain
 * - Optionally syncs the event index tipward for campaign_created
 *
 * Usage (from mezucate/dapp):
 *   node scripts/deploy-growth-campaign.mjs              # testnet dry-check needs --exec
 *   node scripts/deploy-growth-campaign.mjs --exec
 *   node scripts/deploy-growth-campaign.mjs --exec --mainnet
 *
 * Env:
 *   mezucate/contracts/.env  TESTNET_PRIVATE_KEY / MAINNET_PRIVATE_KEY
 *   mezucate/dapp/.env.local DATABASE_URL (required to register)
 *   optional INDEX_API_BASE  (default http://127.0.0.1:3002) for tipward create sync
 */
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  getAddress,
  http,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dappRoot = resolve(__dirname, "..");
const contractsEnvPath = resolve(dappRoot, "../contracts/.env");
const dappEnvPath = resolve(dappRoot, ".env.local");

const exec = process.argv.includes("--exec");
const mainnet = process.argv.includes("--mainnet");

function loadEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const i = trimmed.indexOf("=");
    if (i < 0) continue;
    const key = trimmed.slice(0, i);
    const value = trimmed.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    out[key] = value;
  }
  return out;
}

function loadEnvKey(files, key) {
  for (const file of files) {
    const map = loadEnvFile(file);
    if (map[key]) return map[key];
  }
  return process.env[key] ?? null;
}

const contractsEnv = loadEnvFile(contractsEnvPath);
const dappEnv = loadEnvFile(dappEnvPath);

const pkKey = mainnet ? "MAINNET_PRIVATE_KEY" : "TESTNET_PRIVATE_KEY";
const pkRaw = contractsEnv[pkKey] || process.env[pkKey];
if (!pkRaw) {
  console.error(`Missing ${pkKey} in mezucate/contracts/.env`);
  process.exit(1);
}
const privateKey = pkRaw.startsWith("0x") ? pkRaw : `0x${pkRaw}`;

const FACTORY = "0x04aa089A3B1EC7f75EBE1D280224dA21C9B8856A";
const MARKETS = {
  testnet: {
    chainId: 31611,
    id20: "0x0aeDdEaB271Bc032d6758c34Dc8356632D6F812e",
    gauge: "0xd7611077D3C6434a0C219bE60f2d922a949044c7",
    rpc: contractsEnv.MEZO_TESTNET_RPC_URL || "https://rpc.test.mezo.org",
    explorer: "https://explorer.test.mezo.org",
    factory: FACTORY,
  },
  mainnet: {
    chainId: 31612,
    id20: "0xb894b11A78B762c82Cb095148F5BC11DC93C3560",
    gauge: "0xB50A13B20bBCC48D28fb728961B79334b8527aBD",
    rpc:
      contractsEnv.MEZO_MAINNET_RPC_URL ||
      process.env.MEZO_MAINNET_RPC_URL ||
      "https://rpc-internal.mezo.org",
    explorer: "https://explorer.mezo.org",
    // Mainnet factory from dapp registry when present — fail closed if missing.
    factory: null,
  },
};

const network = mainnet ? "mainnet" : "testnet";
const market = MARKETS[network];

if (mainnet) {
  // Resolve factory from synced registry if available.
  try {
    const registryPath = resolve(dappRoot, "src/contracts/registry.ts");
    const text = readFileSync(registryPath, "utf8");
    const match = text.match(
      /31612:\s*\{[\s\S]*?CampaignFactory:\s*\{[\s\S]*?address:\s*"(0x[a-fA-F0-9]{40})"/,
    );
    if (match) market.factory = match[1];
  } catch {
    /* ignore */
  }
  if (!market.factory) {
    console.error(
      "Mainnet CampaignFactory address not found in dapp registry. Deploy factory first.",
    );
    process.exit(1);
  }
}

const MAX_RECIPIENTS = 8n;
const NAME = "Mezucate Growth Campaign";

const chain = {
  id: market.chainId,
  name: mainnet ? "Mezo Mainnet" : "Mezo Testnet",
  nativeCurrency: { name: "BTC", symbol: "BTC", decimals: 18 },
  rpcUrls: { default: { http: [market.rpc] } },
};

const account = privateKeyToAccount(privateKey);
const publicClient = createPublicClient({
  chain,
  transport: http(market.rpc),
});
const walletClient = createWalletClient({
  account,
  chain,
  transport: http(market.rpc),
});

const createAbi = [
  {
    type: "function",
    name: "create",
    stateMutability: "nonpayable",
    inputs: [
      { name: "id20_", type: "address" },
      { name: "gauge_", type: "address" },
      { name: "maxRecipients_", type: "uint256" },
    ],
    outputs: [{ name: "campaign", type: "address" }],
  },
  {
    type: "event",
    name: "CampaignCreated",
    inputs: [
      { name: "campaign", type: "address", indexed: true },
      { name: "id20", type: "address", indexed: true },
      { name: "gauge", type: "address", indexed: true },
      { name: "maxRecipients", type: "uint256", indexed: false },
      { name: "creator", type: "address", indexed: false },
      { name: "salt", type: "bytes32", indexed: false },
    ],
  },
];

console.log("Network", network, "chainId", market.chainId);
console.log("Deployer", account.address);
console.log("Factory", market.factory);
console.log("Id20 (avMEZOm)", market.id20);
console.log("Gauge", market.gauge);

const bal = await publicClient.getBalance({ address: account.address });
console.log("Balance wei", bal.toString());
if (bal === 0n) {
  console.error("Account has zero gas — fund it first.");
  process.exit(1);
}

const { request, result } = await publicClient.simulateContract({
  address: getAddress(market.factory),
  abi: createAbi,
  functionName: "create",
  args: [getAddress(market.id20), getAddress(market.gauge), MAX_RECIPIENTS],
  account,
});
console.log("Simulate OK, predicted campaign", result);

if (!exec) {
  console.log("Dry-run only. Re-run with --exec to broadcast and register.");
  process.exit(0);
}

const hash = await walletClient.writeContract(request);
console.log("Submitted", hash);
const receipt = await publicClient.waitForTransactionReceipt({
  hash,
  confirmations: 1,
});
console.log("Status", receipt.status, "block", receipt.blockNumber.toString());
if (receipt.status !== "success") {
  console.error("Create tx reverted");
  process.exit(1);
}

let campaign = null;
let creator = account.address;
for (const log of receipt.logs) {
  try {
    const decoded = decodeEventLog({
      abi: createAbi,
      data: log.data,
      topics: log.topics,
    });
    if (decoded.eventName === "CampaignCreated") {
      campaign = decoded.args.campaign;
      creator = decoded.args.creator ?? account.address;
      break;
    }
  } catch {
    /* skip */
  }
}

if (!campaign) {
  console.error("CampaignCreated event not found");
  process.exit(1);
}

campaign = getAddress(campaign);
creator = getAddress(creator);
console.log("Campaign", campaign);
console.log("Creator", creator);
console.log("Explorer", `${market.explorer}/address/${campaign}`);

const databaseUrl =
  dappEnv.DATABASE_URL ||
  process.env.DATABASE_URL ||
  loadEnvKey([dappEnvPath], "DATABASE_URL");
if (!databaseUrl) {
  console.error(
    "DATABASE_URL missing — campaign created on-chain but not registered in growth_campaigns.",
  );
  console.error(
    `Set MEZUCATE_GROWTH_CAMPAIGN=${campaign} and re-run registration.`,
  );
  process.exit(1);
}

const sql = postgres(databaseUrl, { max: 1 });
try {
  const block = await publicClient.getBlock({ blockTag: "latest" });
  await sql`
    INSERT INTO public.mezucate_blockchain_clock (id, chain_id, block_number, block_timestamp)
    VALUES (1, ${market.chainId}, ${Number(block.number)}, to_timestamp(${Number(block.timestamp)}))
    ON CONFLICT (id) DO UPDATE SET
      chain_id = EXCLUDED.chain_id,
      block_number = EXCLUDED.block_number,
      block_timestamp = EXCLUDED.block_timestamp
  `;
  const campaignKey = campaign.toLowerCase();
  const creatorKey = creator.toLowerCase();

  await sql`
    UPDATE growth_campaigns
    SET status = 'ended', updated_at = public.mezucate_blockchain_now()
    WHERE chain_id = ${market.chainId}
      AND status = 'active'
      AND campaign_address <> ${campaignKey}
  `;

  await sql`
    INSERT INTO growth_campaigns (
      chain_id, campaign_address, creator_wallet, market_key, name, status, discord_min_days
    ) VALUES (
      ${market.chainId},
      ${campaignKey},
      ${creatorKey},
      'avMEZOm',
      ${NAME},
      'active',
      30
    )
    ON CONFLICT (chain_id, campaign_address) DO UPDATE SET
      creator_wallet = EXCLUDED.creator_wallet,
      market_key = EXCLUDED.market_key,
      name = EXCLUDED.name,
      status = 'active',
      updated_at = public.mezucate_blockchain_now()
  `;

  // Off-chain meta stub so the address is labeled if opened directly.
  await sql`
    INSERT INTO campaigns (chain_id, address, name, description, market_key)
    VALUES (
      ${market.chainId},
      ${campaignKey},
      ${NAME},
      'Special referral growth campaign. Hidden from Discover and campaign lists.',
      'avMEZOm'
    )
    ON CONFLICT (chain_id, address) DO UPDATE SET
      name = EXCLUDED.name,
      description = EXCLUDED.description,
      market_key = EXCLUDED.market_key,
      updated_at = public.mezucate_blockchain_now()
  `;

  console.log("Registered growth_campaigns row (creator = on-chain creator)");
} finally {
  await sql.end({ timeout: 5 });
}

// Persist env pointer for local bootstrap / Vercel docs.
const envLine = `MEZUCATE_GROWTH_CAMPAIGN=${campaign}`;
if (existsSync(dappEnvPath)) {
  const { readFileSync: read, writeFileSync: write } = await import("node:fs");
  let text = read(dappEnvPath, "utf8");
  if (/^MEZUCATE_GROWTH_CAMPAIGN=/m.test(text)) {
    text = text.replace(
      /^MEZUCATE_GROWTH_CAMPAIGN=.*$/m,
      envLine,
    );
    write(dappEnvPath, text);
    console.log("Updated", envLine, "in .env.local");
  } else {
    appendFileSync(dappEnvPath, `\n${envLine}\n`);
    console.log("Appended", envLine, "to .env.local");
  }
}

const indexBase =
  process.env.INDEX_API_BASE?.replace(/\/$/, "") ||
  dappEnv.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
  "http://127.0.0.1:3002";
try {
  const cursors = await fetch(
    `${indexBase}/api/index/cursors?chainId=${market.chainId}`,
  );
  console.log(
    "Index cursors",
    cursors.status,
    "(run EventIndexSync / sync-event-index.mjs to index the create)",
  );
} catch (err) {
  console.log(
    "Index API unreachable — start the dapp and sync creates when ready.",
    err instanceof Error ? err.message : err,
  );
}

console.log("OK — Growth Campaign ready at", campaign);
console.log("Creator (whitelisted by registration):", creator);
