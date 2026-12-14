import "server-only";

import { and, eq } from "drizzle-orm";
import { getAddress, type Address } from "viem";
import {
  getContractAddress,
  getContractDeploymentBlock,
} from "@/contracts";
import {
  db,
  idxCampaignCreated,
  isDatabaseConfigured,
  scanCursors,
  type ScanCursorRow,
} from "@/lib/db";
import { getId20Market } from "@/lib/markets/id20";
import { storageAddressKey } from "@/lib/storage/addresses";
import {
  mezoMainnetChain,
  mezoTestnetChain,
  type AppChainEnv,
} from "@/lib/web3/chains";
import {
  getIndexedEvent,
  INDEXED_EVENTS,
  resolveContractSource,
  type IndexedEventDefinition,
} from "./registry";
import type { IndexCursor, IndexedEventKey } from "./types";

function chainEnv(chainId: number): AppChainEnv {
  if (chainId === mezoTestnetChain.id) return "testnet";
  if (chainId === mezoMainnetChain.id) return "mainnet";
  throw new Error(`Unsupported chainId ${chainId}`);
}

export function requireIndexDatabase() {
  if (!isDatabaseConfigured()) {
    throw new Error(
      "DATABASE_URL is not configured. Set it to enable the event index.",
    );
  }
}

function toCursor(row: ScanCursorRow): IndexCursor {
  return {
    eventKey: row.eventKey as IndexedEventKey,
    sourceAddress: getAddress(row.sourceAddress),
    fromBlock: row.fromBlock,
    cursorBlock: row.cursorBlock,
    cursorBlockHash: row.cursorBlockHash,
  };
}

async function listIndexedCampaignSources(chainId: number): Promise<
  Array<{ address: Address; fromBlock: number }>
> {
  const rows = await db
    .select({
      campaign: idxCampaignCreated.campaign,
      blockNumber: idxCampaignCreated.blockNumber,
    })
    .from(idxCampaignCreated)
    .where(eq(idxCampaignCreated.chainId, chainId));

  const byAddr = new Map<string, number>();
  for (const row of rows) {
    const prev = byAddr.get(row.campaign);
    if (prev == null || row.blockNumber < prev) {
      byAddr.set(row.campaign, row.blockNumber);
    }
  }

  return [...byAddr.entries()].map(([campaign, fromBlock]) => ({
    address: getAddress(campaign),
    fromBlock,
  }));
}

async function resolveAvMezomId20Source(
  chainId: number,
): Promise<{ address: Address; fromBlock: number } | null> {
  const market = getId20Market("avMEZOm", chainEnv(chainId));
  const id20Key = storageAddressKey(market.id20);
  const rows = await db
    .select({ blockNumber: idxCampaignCreated.blockNumber })
    .from(idxCampaignCreated)
    .where(
      and(
        eq(idxCampaignCreated.chainId, chainId),
        eq(idxCampaignCreated.id20, id20Key),
      ),
    );
  let fromBlock: number | null = null;
  for (const row of rows) {
    if (fromBlock == null || row.blockNumber < fromBlock) {
      fromBlock = row.blockNumber;
    }
  }
  if (fromBlock == null) {
    const factoryFrom = getContractDeploymentBlock(chainId, "CampaignFactory");
    const factoryAddr = getContractAddress(chainId, "CampaignFactory");
    if (factoryAddr && factoryFrom != null) fromBlock = factoryFrom;
  }
  if (fromBlock == null) return null;
  return { address: getAddress(market.id20), fromBlock };
}

async function resolveSources(
  chainId: number,
  def: IndexedEventDefinition,
): Promise<Array<{ address: Address; fromBlock: number }>> {
  if (def.sourceKind === "contract") {
    const one = resolveContractSource(chainId, def);
    return one ? [one] : [];
  }
  if (def.sourceKind === "indexed_campaigns") {
    return listIndexedCampaignSources(chainId);
  }
  if (def.sourceKind === "id20_avmezom") {
    const one = await resolveAvMezomId20Source(chainId);
    return one ? [one] : [];
  }
  return [];
}

async function readCursorRow(
  chainId: number,
  eventKey: string,
  sourceAddress: string,
): Promise<ScanCursorRow | null> {
  const key = storageAddressKey(sourceAddress);
  const rows = await db
    .select()
    .from(scanCursors)
    .where(
      and(
        eq(scanCursors.chainId, chainId),
        eq(scanCursors.eventKey, eventKey),
        eq(scanCursors.sourceAddress, key),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Ensure a cursor row exists. New streams start at fromBlock - 1 so the next
 * scan begins at fromBlock.
 */
export async function ensureCursor(input: {
  chainId: number;
  eventKey: IndexedEventKey;
  sourceAddress: Address;
  fromBlock: number;
}): Promise<IndexCursor> {
  requireIndexDatabase();
  const source = storageAddressKey(input.sourceAddress);
  const existing = await readCursorRow(input.chainId, input.eventKey, source);
  if (existing) return toCursor(existing);

  const initialCursor = input.fromBlock - 1;
  const [row] = await db
    .insert(scanCursors)
    .values({
      chainId: input.chainId,
      eventKey: input.eventKey,
      sourceAddress: source,
      fromBlock: input.fromBlock,
      cursorBlock: initialCursor,
      cursorBlockHash: null,
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();

  if (row) return toCursor(row);
  const again = await readCursorRow(input.chainId, input.eventKey, source);
  if (!again) throw new Error("Failed to create scan cursor");
  return toCursor(again);
}

export async function listCursorsForChain(chainId: number): Promise<{
  configured: true;
  cursors: IndexCursor[];
}> {
  requireIndexDatabase();
  const cursors: IndexCursor[] = [];

  for (const def of INDEXED_EVENTS) {
    const sources = await resolveSources(chainId, def);
    for (const source of sources) {
      cursors.push(
        await ensureCursor({
          chainId,
          eventKey: def.key,
          sourceAddress: source.address,
          fromBlock: source.fromBlock,
        }),
      );
    }
  }

  return { configured: true, cursors };
}

export async function advanceCursor(input: {
  chainId: number;
  eventKey: IndexedEventKey;
  sourceAddress: Address;
  /** Expected cursor before this advance (fromBlock - 1). Rejects lost races. */
  expectedCursorBlock: number;
  toBlock: number;
  tipBlockHash?: string | null;
}): Promise<IndexCursor> {
  requireIndexDatabase();
  const source = storageAddressKey(input.sourceAddress);
  const existing = await readCursorRow(input.chainId, input.eventKey, source);
  if (!existing) {
    throw new Error("Cursor missing; call ensureCursor before ingest");
  }
  if (existing.cursorBlock > input.expectedCursorBlock) {
    // Another writer already advanced past this gap.
    return toCursor(existing);
  }
  if (input.toBlock < existing.cursorBlock) {
    return toCursor(existing);
  }

  const [row] = await db
    .update(scanCursors)
    .set({
      cursorBlock: input.toBlock,
      cursorBlockHash: input.tipBlockHash
        ? input.tipBlockHash.toLowerCase()
        : existing.cursorBlockHash,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(scanCursors.chainId, input.chainId),
        eq(scanCursors.eventKey, input.eventKey),
        eq(scanCursors.sourceAddress, source),
        eq(scanCursors.cursorBlock, input.expectedCursorBlock),
      ),
    )
    .returning();

  if (row) return toCursor(row);
  const again = await readCursorRow(input.chainId, input.eventKey, source);
  if (!again) throw new Error("Cursor missing after advance race");
  return toCursor(again);
}

export async function getCursorOrThrow(input: {
  chainId: number;
  eventKey: IndexedEventKey;
  sourceAddress: Address;
}): Promise<IndexCursor> {
  requireIndexDatabase();
  const def = getIndexedEvent(input.eventKey);
  if (!def) throw new Error(`Unknown eventKey: ${input.eventKey}`);

  const sources = await resolveSources(input.chainId, def);
  const wanted = storageAddressKey(input.sourceAddress);
  const match = sources.find((s) => storageAddressKey(s.address) === wanted);
  if (!match) {
    throw new Error(
      `Source ${wanted} is not a registered scan target for ${input.eventKey}`,
    );
  }
  return ensureCursor({
    chainId: input.chainId,
    eventKey: input.eventKey,
    sourceAddress: match.address,
    fromBlock: match.fromBlock,
  });
}
