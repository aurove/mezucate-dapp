import {
  type AbiEvent,
  type Address,
  type Hex,
  type PublicClient,
  getAddress,
} from "viem";
import { getLogsChunked, MEZO_GET_LOGS_MAX_SPAN } from "@/lib/campaigns/getLogsChunked";
import { getIndexedEvent, INDEXED_EVENTS } from "./registry";
import type {
  IndexCursor,
  IndexedEventKey,
  IngestLogRow,
  IngestResult,
} from "./types";

export type CursorsResponse = {
  configured: boolean;
  chainId?: number;
  cursors: IndexCursor[];
  counts?: Record<string, number> | null;
  error?: string;
};

/** Deduplicate concurrent sync callers (shell + list fetches). */
const syncLocks = new Map<string, Promise<unknown>>();

function withSyncLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = syncLocks.get(key);
  if (existing) return existing as Promise<T>;
  const pending = fn().finally(() => {
    if (syncLocks.get(key) === pending) syncLocks.delete(key);
  });
  syncLocks.set(key, pending);
  return pending;
}

function serializeArgValue(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(serializeArgValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        serializeArgValue(v),
      ]),
    );
  }
  return value;
}

export async function fetchIndexCursors(
  chainId: number,
): Promise<CursorsResponse> {
  const res = await fetch(`/api/index/cursors?chainId=${chainId}`, {
    cache: "no-store",
  });
  const json = (await res.json()) as CursorsResponse & { error?: string };
  if (!res.ok) {
    throw new Error(json.error || "Failed to load index cursors");
  }
  return json;
}

export async function postIndexIngest(body: {
  chainId: number;
  eventKey: IndexedEventKey;
  sourceAddress: Address;
  fromBlock: number;
  toBlock: number;
  tipBlockHash?: Hex | null;
  logs: IngestLogRow[];
}): Promise<IngestResult> {
  const res = await fetch("/api/index/ingest", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as IngestResult & { error?: string; ok?: boolean };
  if (!res.ok) {
    throw new Error(json.error || "Ingest failed");
  }
  return json;
}

export async function fetchIndexedEventRows<T = unknown>(
  eventKey: IndexedEventKey,
  params: Record<string, string | number | undefined>,
): Promise<{ configured: boolean; rows: T[] }> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v == null || v === "") continue;
    qs.set(k, String(v));
  }
  const res = await fetch(`/api/index/events/${eventKey}?${qs.toString()}`, {
    cache: "no-store",
  });
  const json = (await res.json()) as {
    configured?: boolean;
    rows?: T[];
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || "Index query failed");
  return {
    configured: Boolean(json.configured),
    rows: json.rows ?? [],
  };
}

type DecodedLog = {
  address: Address;
  blockNumber: bigint | null;
  logIndex: number | null;
  transactionHash: Hex | null;
  args: Record<string, unknown>;
};

function toIngestRows(logs: DecodedLog[]): IngestLogRow[] {
  const rows: IngestLogRow[] = [];
  for (const log of logs) {
    if (
      log.blockNumber == null ||
      log.logIndex == null ||
      !log.transactionHash
    ) {
      continue;
    }
    rows.push({
      blockNumber: Number(log.blockNumber),
      logIndex: log.logIndex,
      txHash: log.transactionHash,
      address: getAddress(log.address),
      args: serializeArgValue(log.args) as Record<string, unknown>,
    });
  }
  return rows;
}

/**
 * Scan one contiguous gap (cursor+1 → latest) in Mezo-safe chunks and ingest
 * each chunk immediately so progress survives mid-sync failures.
 */
export async function syncCursorGap(input: {
  publicClient: PublicClient;
  chainId: number;
  cursor: IndexCursor;
}): Promise<{ scannedBlocks: number; inserted: number }> {
  const lockKey = `${input.chainId}:${input.cursor.eventKey}:${input.cursor.sourceAddress.toLowerCase()}`;
  return withSyncLock(lockKey, async () => {
    // Re-read cursor under the lock so concurrent callers see advanced tips.
    const fresh = await fetchIndexCursors(input.chainId);
    const cursor =
      fresh.cursors.find(
        (c) =>
          c.eventKey === input.cursor.eventKey &&
          c.sourceAddress.toLowerCase() ===
            input.cursor.sourceAddress.toLowerCase(),
      ) ?? input.cursor;

    const def = getIndexedEvent(cursor.eventKey);
    if (!def) throw new Error(`Unknown eventKey: ${cursor.eventKey}`);

    const latest = await input.publicClient.getBlockNumber();
    const latestNum = Number(latest);
    const start = cursor.cursorBlock + 1;
    if (start > latestNum) {
      return { scannedBlocks: 0, inserted: 0 };
    }

    let fromBlock = start;
    let inserted = 0;
    const chunkSize = Number(MEZO_GET_LOGS_MAX_SPAN);

    while (fromBlock <= latestNum) {
      const toBlock = Math.min(fromBlock + chunkSize - 1, latestNum);
      const logs = (await getLogsChunked(input.publicClient, {
        address: cursor.sourceAddress,
        event: def.abiEvent as AbiEvent,
        fromBlock: BigInt(fromBlock),
        toBlock: BigInt(toBlock),
        chunkSize: MEZO_GET_LOGS_MAX_SPAN,
      })) as DecodedLog[];

      let tipBlockHash: Hex | null = null;
      try {
        const tip = await input.publicClient.getBlock({
          blockNumber: BigInt(toBlock),
        });
        tipBlockHash = tip.hash;
      } catch {
        tipBlockHash = null;
      }

      const result = await postIndexIngest({
        chainId: input.chainId,
        eventKey: cursor.eventKey,
        sourceAddress: cursor.sourceAddress,
        fromBlock,
        toBlock,
        tipBlockHash,
        logs: toIngestRows(logs),
      });
      inserted += result.inserted;
      fromBlock = toBlock + 1;
    }

    return { scannedBlocks: latestNum - start + 1, inserted };
  });
}

export async function syncRegisteredEvents(input: {
  publicClient: PublicClient;
  chainId: number;
}): Promise<{
  configured: boolean;
  synced: Array<{
    eventKey: IndexedEventKey;
    sourceAddress: Address;
    scannedBlocks: number;
    inserted: number;
  }>;
}> {
  const cursorsRes = await fetchIndexCursors(input.chainId);
  if (!cursorsRes.configured) {
    return { configured: false, synced: [] };
  }

  // Pass 1: singleton / contract sources (creates + registry mints)
  // Pass 2: refresh cursors so per-campaign yield streams appear after creates
  const synced: Array<{
    eventKey: IndexedEventKey;
    sourceAddress: Address;
    scannedBlocks: number;
    inserted: number;
  }> = [];

  const pass = async (cursors: IndexCursor[]) => {
    for (const cursor of cursors) {
      const def = getIndexedEvent(cursor.eventKey);
      if (!def) continue;
      const result = await syncCursorGap({
        publicClient: input.publicClient,
        chainId: input.chainId,
        cursor,
      });
      synced.push({
        eventKey: cursor.eventKey,
        sourceAddress: cursor.sourceAddress,
        ...result,
      });
    }
  };

  const first = cursorsRes.cursors.filter((c) => {
    const def = getIndexedEvent(c.eventKey);
    return def?.sourceKind === "contract";
  });
  await pass(first);

  const refreshed = await fetchIndexCursors(input.chainId);
  const second = (refreshed.cursors ?? []).filter((c) => {
    const def = getIndexedEvent(c.eventKey);
    return def?.sourceKind === "indexed_campaigns";
  });
  await pass(second);

  // After campaign clones exist, sync Id20 → campaign transfers (Growth donate Y/D).
  const afterCampaigns = await fetchIndexCursors(input.chainId);
  const third = (afterCampaigns.cursors ?? []).filter((c) => {
    const def = getIndexedEvent(c.eventKey);
    return def?.sourceKind === "id20_avmezom";
  });
  await pass(third);

  return { configured: true, synced };
}

export function listRegisteredEventKeys(): IndexedEventKey[] {
  return INDEXED_EVENTS.map((e) => e.key);
}

/** Sync only contract-scoped interests (factory + registry) for the chain. */
export async function ensureContractEventsIndexed(input: {
  publicClient: PublicClient;
  chainId: number;
  eventKeys?: IndexedEventKey[];
}): Promise<boolean> {
  const cursorsRes = await fetchIndexCursors(input.chainId);
  if (!cursorsRes.configured) return false;
  const wanted = new Set(
    input.eventKeys ??
      INDEXED_EVENTS.filter((e) => e.sourceKind === "contract").map((e) => e.key),
  );
  for (const cursor of cursorsRes.cursors) {
    if (!wanted.has(cursor.eventKey)) continue;
    const def = getIndexedEvent(cursor.eventKey);
    if (def?.sourceKind !== "contract") continue;
    await syncCursorGap({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursor,
    });
  }
  return true;
}

/** After creates exist, sync YieldAllocated for each campaign source. */
export async function ensureYieldAllocatedIndexed(input: {
  publicClient: PublicClient;
  chainId: number;
}): Promise<boolean> {
  const cursorsRes = await fetchIndexCursors(input.chainId);
  if (!cursorsRes.configured) return false;
  for (const cursor of cursorsRes.cursors) {
    if (cursor.eventKey !== "yield_allocated") continue;
    await syncCursorGap({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursor,
    });
  }
  return true;
}

/** After creates exist, sync YieldClaimed for each campaign source. */
export async function ensureYieldClaimedIndexed(input: {
  publicClient: PublicClient;
  chainId: number;
}): Promise<boolean> {
  const cursorsRes = await fetchIndexCursors(input.chainId);
  if (!cursorsRes.configured) return false;
  for (const cursor of cursorsRes.cursors) {
    if (cursor.eventKey !== "yield_claimed") continue;
    await syncCursorGap({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursor,
    });
  }
  return true;
}

/** Sync GaugeRewardsClaimed for each indexed campaign. */
export async function ensureGaugeRewardsClaimedIndexed(input: {
  publicClient: PublicClient;
  chainId: number;
}): Promise<boolean> {
  const cursorsRes = await fetchIndexCursors(input.chainId);
  if (!cursorsRes.configured) return false;
  for (const cursor of cursorsRes.cursors) {
    if (cursor.eventKey !== "gauge_rewards_claimed") continue;
    await syncCursorGap({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursor,
    });
  }
  return true;
}

/** Sync avMEZOm Id20 Transfer → campaign (donate classification at score time). */
export async function ensureCampaignInboundTransferIndexed(input: {
  publicClient: PublicClient;
  chainId: number;
}): Promise<boolean> {
  const cursorsRes = await fetchIndexCursors(input.chainId);
  if (!cursorsRes.configured) return false;
  for (const cursor of cursorsRes.cursors) {
    if (cursor.eventKey !== "campaign_inbound_transfer") continue;
    await syncCursorGap({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursor,
    });
  }
  return true;
}

/** Sync all Growth scoring inputs (claims, gauge harvests, inbound transfers). */
export async function ensureGrowthActivityIndexed(input: {
  publicClient: PublicClient;
  chainId: number;
}): Promise<boolean> {
  const a = await ensureYieldClaimedIndexed(input);
  const b = await ensureGaugeRewardsClaimedIndexed(input);
  const c = await ensureCampaignInboundTransferIndexed(input);
  return a && b && c;
}
