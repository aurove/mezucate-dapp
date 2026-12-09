/**
 * Live Mezo testnet CampaignFactory.create using contracts/.env TESTNET_PRIVATE_KEY.
 * Also exercises the notify store lifecycle shape used by TransactionFlowButton.
 *
 * Usage (from mezucate/dapp):
 *   node scripts/test-create-campaign.mjs
 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  http,
  parseAbiItem,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const dappRoot = resolve(__dirname, "..");
const contractsEnv = resolve(dappRoot, "../contracts/.env");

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
const privateKey = (pkRaw.startsWith("0x") ? pkRaw : `0x${pkRaw}`);

const FACTORY = "0x04aa089A3B1EC7f75EBE1D280224dA21C9B8856A";
const ID20 = "0xf2aeB53d71CD541EFeaA37788F0841D7d21612F9";
const GAUGE = "0xA283116a40ea16389EDe116Ea6E7B45965eAd00B";
const MAX_RECIPIENTS = 8n;

const mezoTestnet = {
  id: 31611,
  name: "Mezo Testnet",
  nativeCurrency: { name: "BTC", symbol: "BTC", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.test.mezo.org"] } },
};

const account = privateKeyToAccount(privateKey);
const publicClient = createPublicClient({
  chain: mezoTestnet,
  transport: http(),
});
const walletClient = createWalletClient({
  account,
  chain: mezoTestnet,
  transport: http(),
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

// Minimal notify lifecycle mirror
const notifications = [];
function pendingTx(title, message) {
  const id = `n${notifications.length + 1}`;
  notifications.push({ id, type: "pending", title, message });
  return id;
}
function txSent(id, hash) {
  const n = notifications.find((x) => x.id === id);
  if (n) {
    n.txHash = hash;
    n.message = "Transaction submitted.";
  }
}
function txConfirmed(id) {
  const n = notifications.find((x) => x.id === id);
  if (n) {
    n.type = "success";
    n.message = "Transaction confirmed.";
  }
}

console.log("Account", account.address);
const bal = await publicClient.getBalance({ address: account.address });
console.log("Balance wei", bal.toString());
if (bal === 0n) {
  console.error("Account has zero gas — fund it on Mezo testnet first.");
  process.exit(1);
}

console.log("Simulating CampaignFactory.create…");
const { request, result } = await publicClient.simulateContract({
  address: FACTORY,
  abi: createAbi,
  functionName: "create",
  args: [ID20, GAUGE, MAX_RECIPIENTS],
  account,
});
console.log("Simulate OK, predicted campaign", result);

const notifyId = pendingTx("Deploy campaign", "Confirm in wallet…");
const hash = await walletClient.writeContract(request);
txSent(notifyId, hash);
console.log("Submitted", hash);

const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1 });
txConfirmed(notifyId);
console.log("Status", receipt.status, "block", receipt.blockNumber.toString());

let campaign = null;
for (const log of receipt.logs) {
  try {
    const decoded = decodeEventLog({
      abi: createAbi,
      data: log.data,
      topics: log.topics,
    });
    if (decoded.eventName === "CampaignCreated") {
      campaign = decoded.args.campaign;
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

console.log("Campaign", campaign);
console.log("Explorer", `https://explorer.test.mezo.org/address/${campaign}`);
console.log("Notifications", JSON.stringify(notifications, null, 2));
console.log("OK");
