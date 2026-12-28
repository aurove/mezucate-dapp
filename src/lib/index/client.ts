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

/** Short-lived in-memory cursors cache shared across sync helpers. */
const CURSORS_CACHE_TTL_MS = 3_000;
const cursorsCache = new Map<
  number,
  { at: number; pending?: Promise<CursorsResponse>; value?: CursorsResponse }
>();

function invalidateCursorsCache(chainId?: number) {
  if (chainId == null) {
    cursorsCache.clear();
    return;
  }
  cursorsCache.delete(chainId);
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
  options?: { force?: boolean },
): Promise<CursorsResponse> {
  const now = Date.now();
  const cached = cursorsCache.get(chainId);
  if (
    !options?.force &&
    cached?.value &&
    now - cached.at < CURSORS_CACHE_TTL_MS
  ) {
    return cached.value;
  }
  if (!options?.force && cached?.pending) {
    return cached.pending;
  }

  const pending = (async () => {
    const res = await fetch(`/api/index/cursors?chainId=${chainId}`, {
      cache: "no-store",
    });
    const json = (await res.json()) as CursorsResponse & { error?: string };
    if (!res.ok) {
      throw new Error(json.error || "Failed to load index cursors");
    }
    cursorsCache.set(chainId, { at: Date.now(), value: json });
    return json;
  })();

  cursorsCache.set(chainId, {
    at: cached?.at ?? 0,
    value: cached?.value,
    pending,
  });

  try {
    return await pending;
  } catch (error) {
    const current = cursorsCache.get(chainId);
    if (current?.pending === pending) {
      cursorsCache.set(chainId, {
        at: current.at,
        value: current.value,
      });
    }
    throw error;
  }
}

function patchCachedCursor(chainId: number, cursor: IndexCursor) {
  const cached = cursorsCache.get(chainId);
  if (!cached?.value) return;
  const next = cached.value.cursors.map((c) =>
    c.eventKey === cursor.eventKey &&
    c.sourceAddress.toLowerCase() === cursor.sourceAddress.toLowerCase()
      ? cursor
      : c,
  );
  const has = next.some(
    (c) =>
      c.eventKey === cursor.eventKey &&
      c.sourceAddress.toLowerCase() === cursor.sourceAddress.toLowerCase(),
  );
  cursorsCache.set(chainId, {
    at: Date.now(),
    value: {
      ...cached.value,
      cursors: has ? next : [...next, cursor],
    },
  });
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
 *
 * Uses the caller-provided cursor (and optional tip). Does not re-fetch the
 * full cursors list per source — that was the main traffic multiplier.
 */
export async function syncCursorGap(input: {
  publicClient: PublicClient;
  chainId: number;
  cursor: IndexCursor;
  /** Shared tip; fetched once per sync pass when omitted. */
  latestBlock?: number;
}): Promise<{ scannedBlocks: number; inserted: number; cursor: IndexCursor }> {
  const lockKey = `${input.chainId}:${input.cursor.eventKey}:${input.cursor.sourceAddress.toLowerCase()}`;
  return withSyncLock(lockKey, async () => {
    let cursor = input.cursor;
    const cached = cursorsCache.get(input.chainId)?.value;
    if (cached) {
      const fresher = cached.cursors.find(
        (c) =>
          c.eventKey === cursor.eventKey &&
          c.sourceAddress.toLowerCase() ===
            cursor.sourceAddress.toLowerCase(),
      );
      if (fresher && fresher.cursorBlock > cursor.cursorBlock) {
        cursor = fresher;
      }
    }

    const def = getIndexedEvent(
      cursor.eventKey,
      input.chainId,
      cursor.sourceAddress,
    );
    if (!def) throw new Error(`Unknown eventKey: ${cursor.eventKey}`);

    const latestNum =
      input.latestBlock ??
      Number(await input.publicClient.getBlockNumber());
    const start = cursor.cursorBlock + 1;
    if (start > latestNum) {
      return { scannedBlocks: 0, inserted: 0, cursor };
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
      cursor = {
        ...cursor,
        cursorBlock: result.cursorBlock,
        cursorBlockHash: tipBlockHash,
      };
      patchCachedCursor(input.chainId, cursor);
      fromBlock = toBlock + 1;
    }

    return { scannedBlocks: latestNum - start + 1, inserted, cursor };
  });
}

async function syncCursorList(input: {
  publicClient: PublicClient;
  chainId: number;
  cursors: IndexCursor[];
  latestBlock: number;
  synced: Array<{
    eventKey: IndexedEventKey;
    sourceAddress: Address;
    scannedBlocks: number;
    inserted: number;
  }>;
}): Promise<number> {
  let insertedTotal = 0;
  for (const cursor of input.cursors) {
    const def = getIndexedEvent(cursor.eventKey, input.chainId);
    if (!def) continue;
    if (cursor.cursorBlock + 1 > input.latestBlock) {
      input.synced.push({
        eventKey: cursor.eventKey,
        sourceAddress: cursor.sourceAddress,
        scannedBlocks: 0,
        inserted: 0,
      });
      continue;
    }
    const result = await syncCursorGap({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursor,
      latestBlock: input.latestBlock,
    });
    insertedTotal += result.inserted;
    input.synced.push({
      eventKey: cursor.eventKey,
      sourceAddress: cursor.sourceAddress,
      scannedBlocks: result.scannedBlocks,
      inserted: result.inserted,
    });
  }
  return insertedTotal;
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
  return withSyncLock(`sync-all:${input.chainId}`, async () => {
    const cursorsRes = await fetchIndexCursors(input.chainId);
    if (!cursorsRes.configured) {
      return { configured: false, synced: [] };
    }

    const latestBlock = Number(await input.publicClient.getBlockNumber());
    const synced: Array<{
      eventKey: IndexedEventKey;
      sourceAddress: Address;
      scannedBlocks: number;
      inserted: number;
    }> = [];

    // Pass 1: singleton / contract sources (creates + registry mints)
    const first = cursorsRes.cursors.filter((c) => {
      const def = getIndexedEvent(c.eventKey, input.chainId);
      return def?.sourceKind === "contract";
    });
    const createdInserted = await syncCursorList({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursors: first,
      latestBlock,
      synced,
    });

    // Pass 2: per-campaign streams. Refresh only when creates landed so new
    // campaign sources appear; otherwise reuse the cached cursor list.
    let campaignCursors = cursorsRes.cursors;
    if (createdInserted > 0) {
      invalidateCursorsCache(input.chainId);
      campaignCursors = (await fetchIndexCursors(input.chainId, { force: true }))
        .cursors;
    }
    const second = campaignCursors.filter((c) => {
      const def = getIndexedEvent(c.eventKey, input.chainId);
      return def?.sourceKind === "indexed_campaigns";
    });
    await syncCursorList({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursors: second,
      latestBlock,
      synced,
    });

    // Pass 3: avMEZOm inbound transfers (same tip; refresh only after creates).
    const third = campaignCursors.filter((c) => {
      const def = getIndexedEvent(c.eventKey, input.chainId);
      return def?.sourceKind === "id20_avmezom";
    });
    await syncCursorList({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursors: third,
      latestBlock,
      synced,
    });

    return { configured: true, synced };
  });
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
  const latestBlock = Number(await input.publicClient.getBlockNumber());
  const wanted = new Set(
    input.eventKeys ??
      INDEXED_EVENTS.filter((e) => e.sourceKind === "contract").map((e) => e.key),
  );
  for (const cursor of cursorsRes.cursors) {
    if (!wanted.has(cursor.eventKey)) continue;
    const def = getIndexedEvent(cursor.eventKey, input.chainId);
    if (def?.sourceKind !== "contract") continue;
    await syncCursorGap({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursor,
      latestBlock,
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
  const latestBlock = Number(await input.publicClient.getBlockNumber());
  for (const cursor of cursorsRes.cursors) {
    if (cursor.eventKey !== "yield_allocated") continue;
    await syncCursorGap({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursor,
      latestBlock,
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
  const latestBlock = Number(await input.publicClient.getBlockNumber());
  for (const cursor of cursorsRes.cursors) {
    if (cursor.eventKey !== "yield_claimed") continue;
    await syncCursorGap({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursor,
      latestBlock,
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
  const latestBlock = Number(await input.publicClient.getBlockNumber());
  for (const cursor of cursorsRes.cursors) {
    if (cursor.eventKey !== "gauge_rewards_claimed") continue;
    await syncCursorGap({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursor,
      latestBlock,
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
  const latestBlock = Number(await input.publicClient.getBlockNumber());
  for (const cursor of cursorsRes.cursors) {
    if (cursor.eventKey !== "campaign_inbound_transfer") continue;
    await syncCursorGap({
      publicClient: input.publicClient,
      chainId: input.chainId,
      cursor,
      latestBlock,
    });
  }
  return true;
}

/** Sync all Growth scoring inputs (allocations, claims, gauge, inbound). */
export async function ensureGrowthActivityIndexed(input: {
  publicClient: PublicClient;
  chainId: number;
}): Promise<boolean> {
  const a = await ensureYieldAllocatedIndexed(input);
  const b = await ensureYieldClaimedIndexed(input);
  const c = await ensureGaugeRewardsClaimedIndexed(input);
  const d = await ensureCampaignInboundTransferIndexed(input);
  return a && b && c && d;
}
