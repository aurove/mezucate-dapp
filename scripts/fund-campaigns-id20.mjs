/**
 * Fund Mezucate campaigns from deployer Id20 balances.
 *
 * - avMEZOm: reserve 25% for Growth Campaign `deposit`; donate remaining 75%
 *   evenly across all avMEZOm campaigns (including Growth).
 * - avBTCm: donate 100% evenly across avBTCm campaigns (skipped when balance 0).
 *
 * Usage (from mezucate/dapp):
 *   node scripts/fund-campaigns-id20.mjs
 *   node scripts/fund-campaigns-id20.mjs --exec
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  formatUnits,
  getAddress,
  http,
  parseAbi,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dappRoot = resolve(__dirname, "..");
const contractsEnvPath = resolve(dappRoot, "../contracts/.env");
const dappEnvPath = resolve(dappRoot, ".env.local");
const exec = process.argv.includes("--exec");

function loadEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const i = trimmed.indexOf("=");
    if (i < 0) continue;
    out[trimmed.slice(0, i)] = trimmed
      .slice(i + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  return out;
}

const contractsEnv = loadEnvFile(contractsEnvPath);
const dappEnv = loadEnvFile(dappEnvPath);
const pkRaw = contractsEnv.TESTNET_PRIVATE_KEY || process.env.TESTNET_PRIVATE_KEY;
if (!pkRaw) {
  console.error("Missing TESTNET_PRIVATE_KEY");
  process.exit(1);
}
const privateKey = pkRaw.startsWith("0x") ? pkRaw : `0x${pkRaw}`;

const MARKETS = {
  avBTCm: getAddress("0xf2aeB53d71CD541EFeaA37788F0841D7d21612F9"),
  avMEZOm: getAddress("0x0aeDdEaB271Bc032d6758c34Dc8356632D6F812e"),
};

const chain = {
  id: 31611,
  name: "Mezo Testnet",
  nativeCurrency: { name: "BTC", symbol: "BTC", decimals: 18 },
  rpcUrls: {
    default: {
      http: [contractsEnv.MEZO_TESTNET_RPC_URL || "https://rpc.test.mezo.org"],
    },
  },
};

const account = privateKeyToAccount(privateKey);
const publicClient = createPublicClient({ chain, transport: http() });
const walletClient = createWalletClient({
  account,
  chain,
  transport: http(),
});

const erc20Abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function symbol() view returns (string)",
]);

const campaignAbi = parseAbi([
  "function deposit(uint256 amount)",
  "function id20() view returns (address)",
]);

const apiBase =
  process.env.INDEX_API_BASE?.replace(/\/$/, "") ||
  dappEnv.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
  "http://127.0.0.1:3002";

async function listCampaigns() {
  const res = await fetch(`${apiBase}/api/campaigns?chainId=31611&limit=200`, {
    cache: "no-store",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || "Failed to list campaigns");
  const growthRes = await fetch(`${apiBase}/api/growth?chainId=31611`, {
    cache: "no-store",
  });
  const growthJson = await growthRes.json();
  const rows = (json.campaigns || []).map((c) => ({
    address: getAddress(c.address),
    id20: getAddress(c.id20),
    name: c.name || c.address,
  }));
  if (growthJson.campaign?.campaignAddress) {
    const g = getAddress(growthJson.campaign.campaignAddress);
    if (!rows.some((r) => r.address.toLowerCase() === g.toLowerCase())) {
      rows.push({
        address: g,
        id20: MARKETS.avMEZOm,
        name: growthJson.campaign.name || "Growth Campaign",
      });
    }
  }
  return {
    rows,
    growth: growthJson.campaign
      ? getAddress(growthJson.campaign.campaignAddress)
      : null,
  };
}

function splitEven(total, n) {
  if (n <= 0 || total <= 0n) return [];
  const each = total / BigInt(n);
  const amounts = Array.from({ length: n }, () => each);
  const used = each * BigInt(n);
  amounts[0] += total - used;
  return amounts;
}

/** Mezo RPC rejects estimates below EIP-7623 calldata floor — pin a safe gas. */
const TX_GAS = 120_000n;

async function ensureApprove(token, spender, amount) {
  const allowance = await publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [account.address, spender],
  });
  if (allowance >= amount) return null;
  const hash = await walletClient.writeContract({
    address: token,
    abi: erc20Abi,
    functionName: "approve",
    args: [spender, amount],
    gas: TX_GAS,
  });
  await publicClient.waitForTransactionReceipt({ hash, confirmations: 1 });
  return hash;
}

async function donateTransfer(token, campaign, amount) {
  const hash = await walletClient.writeContract({
    address: token,
    abi: erc20Abi,
    functionName: "transfer",
    args: [campaign, amount],
    gas: TX_GAS,
  });
  await publicClient.waitForTransactionReceipt({ hash, confirmations: 1 });
  return hash;
}

async function sponsorDeposit(campaign, token, amount) {
  await ensureApprove(token, campaign, amount);
  const hash = await walletClient.writeContract({
    address: campaign,
    abi: campaignAbi,
    functionName: "deposit",
    args: [amount],
    gas: 350_000n,
  });
  await publicClient.waitForTransactionReceipt({ hash, confirmations: 1 });
  return hash;
}

console.log("Deployer", account.address);
console.log("API", apiBase);

const { rows, growth } = await listCampaigns();
if (!growth) {
  console.error("No active Growth campaign registered — aborting.");
  process.exit(1);
}
console.log("Growth", growth);
console.log(
  "Campaigns",
  rows.map((r) => `${r.name} ${r.address} id20=${r.id20}`),
);

for (const [marketKey, token] of Object.entries(MARKETS)) {
  const balance = await publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [account.address],
  });
  const symbol = await publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "symbol",
  });
  console.log(`\n${marketKey} (${symbol}) balance`, formatUnits(balance, 18));

  const matching = rows.filter(
    (r) => r.id20.toLowerCase() === token.toLowerCase(),
  );
  if (matching.length === 0) {
    console.log("No matching campaigns — skip");
    continue;
  }
  if (balance === 0n) {
    console.log("Zero balance — skip");
    continue;
  }

  let reserve = 0n;
  let donatePool = balance;
  if (marketKey === "avMEZOm") {
    reserve = (balance * 25n) / 100n;
    donatePool = balance - reserve;
  }

  const donateAmounts = splitEven(donatePool, matching.length);
  console.log(
    "Plan donate",
    formatUnits(donatePool, 18),
    "across",
    matching.length,
    "campaigns",
  );
  if (reserve > 0n) {
    console.log("Plan Growth deposit reserve", formatUnits(reserve, 18));
  }

  if (!exec) {
    matching.forEach((c, i) => {
      console.log(
        "  donate",
        formatUnits(donateAmounts[i], 18),
        "→",
        c.address,
        c.name,
      );
    });
    if (reserve > 0n) {
      console.log("  deposit", formatUnits(reserve, 18), "→ Growth", growth);
    }
    continue;
  }

  for (let i = 0; i < matching.length; i++) {
    const amount = donateAmounts[i];
    if (amount <= 0n) continue;
    const c = matching[i];
    console.log(
      "Donating",
      formatUnits(amount, 18),
      "→",
      c.address,
      c.name,
    );
    const hash = await donateTransfer(token, c.address, amount);
    console.log("  tx", hash);
  }

  if (reserve > 0n) {
    console.log("Depositing", formatUnits(reserve, 18), "→ Growth", growth);
    const hash = await sponsorDeposit(growth, token, reserve);
    console.log("  tx", hash);
  }
}

if (!exec) {
  console.log("\nDry-run only. Re-run with --exec to broadcast.");
} else {
  console.log("\nOK — funding complete");
}
