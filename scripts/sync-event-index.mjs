#!/usr/bin/env node
/**
 * Tipward event-index catch-up against a running dapp (local or prod).
 *
 * Usage:
 *   INDEX_API_BASE=http://127.0.0.1:3002 CHAIN_ID=31611 node scripts/sync-event-index.mjs
 *   INDEX_API_BASE=https://mezucate.me CHAIN_ID=31611 node scripts/sync-event-index.mjs
 *
 * Requires DATABASE_URL on the target so /api/index/* is configured.
 */
import {
  createPublicClient,
  getAddress,
  http,
  parseAbiItem,
} from "viem";

const API_BASE = (
  process.env.INDEX_API_BASE ||
  "http://127.0.0.1:3002"
).replace(/\/$/, "");
const CHAIN_ID = Number(process.env.CHAIN_ID || 31611);
const RPC =
  process.env.MEZO_RPC_URL?.trim() ||
  (CHAIN_ID === 31612
    ? "https://rpc.mezo.org"
    : "https://rpc.test.mezo.org");
const MAX_SPAN = 10_000;

const LEGACY_CAMPAIGN_FACTORY = {
  31611: "0x04aa089A3B1EC7f75EBE1D280224dA21C9B8856A",
};

const EVENTS = {
  campaign_created: parseAbiItem(
    "event CampaignCreated(address indexed campaign, address indexed id20, address indexed gauge, address creator, bytes32 salt)",
  ),
  campaign_created_legacy: parseAbiItem(
    "event CampaignCreated(address indexed campaign, address indexed id20, address indexed gauge, uint256 maxRecipients, address creator, bytes32 salt)",
  ),
  position_minted: parseAbiItem(
    "event PositionMinted(uint256 indexed tokenId, address indexed vault, address indexed to, uint256 amount)",
  ),
  yield_allocated: parseAbiItem(
    "event YieldAllocated(address indexed recipient, uint256 amount)",
  ),
};

function eventForCursor(cursor) {
  if (cursor.eventKey !== "campaign_created") return EVENTS[cursor.eventKey];
  const legacy = LEGACY_CAMPAIGN_FACTORY[CHAIN_ID];
  if (
    legacy &&
    cursor.sourceAddress.toLowerCase() === legacy.toLowerCase()
  ) {
    return EVENTS.campaign_created_legacy;
  }
  return EVENTS.campaign_created;
}

function serializeArgValue(value) {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(serializeArgValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, serializeArgValue(v)]),
    );
  }
  return value;
}

async function getLogsChunked(client, params) {
  const latest =
    params.toBlock == null || params.toBlock === "latest"
      ? await client.getBlockNumber()
      : BigInt(params.toBlock);
  const fromStart = BigInt(params.fromBlock);
  if (latest < fromStart) return [];
  const out = [];
  let from = fromStart;
  while (from <= latest) {
    const end = from + BigInt(MAX_SPAN) - 1n;
    const to = end > latest ? latest : end;
    const chunk = await client.getLogs({
      ...params,
      fromBlock: from,
      toBlock: to,
    });
    out.push(...chunk);
    from = to + 1n;
  }
  return out;
}

async function fetchCursors() {
  const res = await fetch(`${API_BASE}/api/index/cursors?chainId=${CHAIN_ID}`, {
    cache: "no-store",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `cursors ${res.status}`);
  return json;
}

async function postIngest(body) {
  const res = await fetch(`${API_BASE}/api/index/ingest`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `ingest ${res.status}`);
  return json;
}

async function syncCursor(client, cursor) {
  const event = eventForCursor(cursor);
  if (!event) {
    console.warn(`skip unknown eventKey ${cursor.eventKey}`);
    return { scanned: 0, inserted: 0 };
  }
  const latest = Number(await client.getBlockNumber());
  let fromBlock = cursor.cursorBlock + 1;
  if (fromBlock > latest) return { scanned: 0, inserted: 0 };

  let inserted = 0;
  while (fromBlock <= latest) {
    const toBlock = Math.min(fromBlock + MAX_SPAN - 1, latest);
    const logs = await getLogsChunked(client, {
      address: getAddress(cursor.sourceAddress),
      event,
      fromBlock: BigInt(fromBlock),
      toBlock: BigInt(toBlock),
    });
    let tipBlockHash = null;
    try {
      const tip = await client.getBlock({ blockNumber: BigInt(toBlock) });
      tipBlockHash = tip.hash;
    } catch {
      tipBlockHash = null;
    }
    const rows = logs
      .filter(
        (log) =>
          log.blockNumber != null &&
          log.logIndex != null &&
          log.transactionHash,
      )
      .map((log) => ({
        blockNumber: Number(log.blockNumber),
        logIndex: log.logIndex,
        txHash: log.transactionHash,
        address: getAddress(log.address),
        args: serializeArgValue(log.args ?? {}),
      }));
    const result = await postIngest({
      chainId: CHAIN_ID,
      eventKey: cursor.eventKey,
      sourceAddress: getAddress(cursor.sourceAddress),
      fromBlock,
      toBlock,
      tipBlockHash,
      logs: rows,
    });
    inserted += result.inserted ?? 0;
    console.log(
      `  ${cursor.eventKey} @ ${cursor.sourceAddress.slice(0, 10)}… ` +
        `blocks ${fromBlock}-${toBlock}: logs=${rows.length} inserted=${result.inserted}`,
    );
    fromBlock = toBlock + 1;
  }
  return { scanned: latest - (cursor.cursorBlock + 1) + 1, inserted };
}

async function main() {
  console.log(`API ${API_BASE} chain ${CHAIN_ID} rpc ${RPC}`);
  const client = createPublicClient({
    transport: http(RPC),
  });

  const first = await fetchCursors();
  if (!first.configured) {
    throw new Error("Index not configured (DATABASE_URL missing on target)");
  }
  console.log("initial counts", first.counts);

  const contractCursors = (first.cursors ?? []).filter(
    (c) =>
      c.eventKey === "campaign_created" || c.eventKey === "position_minted",
  );
  let totalInserted = 0;
  for (const cursor of contractCursors) {
    const r = await syncCursor(client, cursor);
    totalInserted += r.inserted;
  }

  const refreshed = await fetchCursors();
  const yieldCursors = (refreshed.cursors ?? []).filter(
    (c) => c.eventKey === "yield_allocated",
  );
  for (const cursor of yieldCursors) {
    const r = await syncCursor(client, cursor);
    totalInserted += r.inserted;
  }

  const final = await fetchCursors();
  console.log("final counts", final.counts);
  console.log(`done inserted=${totalInserted}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
