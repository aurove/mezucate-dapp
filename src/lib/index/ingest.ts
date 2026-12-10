import "server-only";

import { getAddress, isAddress, isHex, type Address, type Hex } from "viem";
import {
  db,
  idxCampaignCreated,
  idxPositionMinted,
  idxYieldAllocated,
} from "@/lib/db";
import { storageAddressKey } from "@/lib/storage/addresses";
import { linkCampaignMetaToCreateEvent } from "@/lib/storage/campaigns";
import { advanceCursor, getCursorOrThrow, requireIndexDatabase } from "./cursors";
import { getIndexedEvent } from "./registry";
import {
  INDEX_ALLOWED_CHAIN_IDS,
  INDEX_INGEST_MAX_LOGS,
  type IngestLogRow,
  type IngestRequest,
  type IngestResult,
  type IndexedEventKey,
} from "./types";

/**
 * Auth model #1 — Open ingest with validation.
 *
 * Anyone who can reach this API may POST decoded logs. There is no wallet
 * signature. Safety comes from:
 * - chain allowlist
 * - registry allowlist (eventKey + sourceAddress)
 * - contiguous cursor adjacency (no gaps / no skip-ahead)
 * - batch size cap
 * - per-row field validation
 * - PK upsert dedupe on (chain_id, tx_hash, log_index)
 *
 * Suitable for local/shared team DBs. Public internet deploys should add rate
 * limits or edge auth later; this model is intentional, not an oversight.
 */

function assertAllowedChain(chainId: number) {
  if (
    !(INDEX_ALLOWED_CHAIN_IDS as readonly number[]).includes(chainId)
  ) {
    throw new Error(`chainId ${chainId} is not allowlisted for indexing`);
  }
}

function parseBlock(value: number | string, label: string): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`Invalid ${label}`);
  }
  return n;
}

function requireAddress(value: unknown, label: string): Address {
  if (typeof value !== "string" || !isAddress(value)) {
    throw new Error(`Invalid ${label}`);
  }
  return getAddress(value);
}

function requireHex(value: unknown, label: string): Hex {
  if (typeof value !== "string" || !isHex(value)) {
    throw new Error(`Invalid ${label}`);
  }
  return value;
}

function uintToNumericString(value: unknown, label: string): string {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.trunc(value).toString();
  }
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  throw new Error(`Invalid ${label}`);
}

function normalizeIngestLogs(logs: IngestLogRow[]) {
  return logs.map((log, i) => {
    const blockNumber = parseBlock(log.blockNumber, `logs[${i}].blockNumber`);
    const logIndex = parseBlock(log.logIndex, `logs[${i}].logIndex`);
    return {
      blockNumber,
      logIndex,
      txHash: requireHex(log.txHash, `logs[${i}].txHash`).toLowerCase(),
      address: storageAddressKey(
        requireAddress(log.address, `logs[${i}].address`),
      ),
      args: log.args ?? {},
    };
  });
}

async function upsertCampaignCreated(
  chainId: number,
  sourceAddress: string,
  rows: ReturnType<typeof normalizeIngestLogs>,
) {
  let inserted = 0;
  for (const row of rows) {
    if (row.address !== sourceAddress) {
      throw new Error("CampaignCreated log.address must match sourceAddress");
    }
    const campaign = storageAddressKey(
      requireAddress(row.args.campaign, "args.campaign"),
    );
    const id20 = storageAddressKey(requireAddress(row.args.id20, "args.id20"));
    const gauge = storageAddressKey(
      requireAddress(row.args.gauge, "args.gauge"),
    );
    const creator = storageAddressKey(
      requireAddress(row.args.creator, "args.creator"),
    );
    const maxRecipients = Number(row.args.maxRecipients);
    if (!Number.isInteger(maxRecipients) || maxRecipients < 1) {
      throw new Error("Invalid args.maxRecipients");
    }
    const salt =
      typeof row.args.salt === "string" && isHex(row.args.salt)
        ? row.args.salt.toLowerCase()
        : "0x";

    const result = await db
      .insert(idxCampaignCreated)
      .values({
        chainId,
        txHash: row.txHash,
        logIndex: row.logIndex,
        blockNumber: row.blockNumber,
        campaign,
        id20,
        gauge,
        creator,
        maxRecipients,
        salt,
      })
      .onConflictDoNothing()
      .returning({ txHash: idxCampaignCreated.txHash });
    if (result.length > 0) inserted += 1;
    // Attach any pre-existing off-chain meta row (FK nullable → set once).
    await linkCampaignMetaToCreateEvent({
      chainId,
      campaign,
      txHash: row.txHash,
      logIndex: row.logIndex,
    }).catch(() => false);
  }
  return inserted;
}

async function upsertYieldAllocated(
  chainId: number,
  sourceAddress: string,
  rows: ReturnType<typeof normalizeIngestLogs>,
) {
  let inserted = 0;
  for (const row of rows) {
    if (row.address !== sourceAddress) {
      throw new Error("YieldAllocated log.address must match sourceAddress");
    }
    const recipient = storageAddressKey(
      requireAddress(row.args.recipient, "args.recipient"),
    );
    const amount = uintToNumericString(row.args.amount, "args.amount");

    const result = await db
      .insert(idxYieldAllocated)
      .values({
        chainId,
        txHash: row.txHash,
        logIndex: row.logIndex,
        blockNumber: row.blockNumber,
        campaign: sourceAddress,
        recipient,
        amount,
      })
      .onConflictDoNothing()
      .returning({ txHash: idxYieldAllocated.txHash });
    if (result.length > 0) inserted += 1;
  }
  return inserted;
}

async function upsertPositionMinted(
  chainId: number,
  sourceAddress: string,
  rows: ReturnType<typeof normalizeIngestLogs>,
) {
  let inserted = 0;
  for (const row of rows) {
    if (row.address !== sourceAddress) {
      throw new Error("PositionMinted log.address must match sourceAddress");
    }
    const vault = storageAddressKey(
      requireAddress(row.args.vault, "args.vault"),
    );
    const to = storageAddressKey(requireAddress(row.args.to, "args.to"));
    const tokenId = uintToNumericString(row.args.tokenId, "args.tokenId");
    const amount = uintToNumericString(row.args.amount, "args.amount");

    const result = await db
      .insert(idxPositionMinted)
      .values({
        chainId,
        txHash: row.txHash,
        logIndex: row.logIndex,
        blockNumber: row.blockNumber,
        registry: sourceAddress,
        vault,
        to,
        tokenId,
        amount,
      })
      .onConflictDoNothing()
      .returning({ txHash: idxPositionMinted.txHash });
    if (result.length > 0) inserted += 1;
  }
  return inserted;
}

export async function ingestEventBatch(
  body: IngestRequest,
): Promise<IngestResult> {
  requireIndexDatabase();
  assertAllowedChain(body.chainId);

  const def = getIndexedEvent(body.eventKey);
  if (!def) throw new Error(`Unknown eventKey: ${body.eventKey}`);

  const sourceAddress = requireAddress(body.sourceAddress, "sourceAddress");
  const fromBlock = parseBlock(body.fromBlock, "fromBlock");
  const toBlock = parseBlock(body.toBlock, "toBlock");
  if (toBlock < fromBlock) throw new Error("toBlock must be >= fromBlock");

  if (!Array.isArray(body.logs)) throw new Error("logs must be an array");
  if (body.logs.length > INDEX_INGEST_MAX_LOGS) {
    throw new Error(`logs exceeds max batch size ${INDEX_INGEST_MAX_LOGS}`);
  }

  const cursor = await getCursorOrThrow({
    chainId: body.chainId,
    eventKey: body.eventKey as IndexedEventKey,
    sourceAddress,
  });

  const expectedFrom = cursor.cursorBlock + 1;
  if (fromBlock !== expectedFrom) {
    throw new Error(
      `fromBlock must be contiguous (expected ${expectedFrom}, got ${fromBlock})`,
    );
  }

  const sourceKey = storageAddressKey(sourceAddress);
  const rows = normalizeIngestLogs(body.logs);
  for (const row of rows) {
    if (row.blockNumber < fromBlock || row.blockNumber > toBlock) {
      throw new Error(
        `log block ${row.blockNumber} outside ingest range [${fromBlock}, ${toBlock}]`,
      );
    }
  }

  let inserted = 0;
  if (body.eventKey === "campaign_created") {
    inserted = await upsertCampaignCreated(body.chainId, sourceKey, rows);
  } else if (body.eventKey === "yield_allocated") {
    inserted = await upsertYieldAllocated(body.chainId, sourceKey, rows);
  } else if (body.eventKey === "position_minted") {
    inserted = await upsertPositionMinted(body.chainId, sourceKey, rows);
  } else {
    throw new Error(`Ingest not implemented for ${body.eventKey}`);
  }

  const tip =
    body.tipBlockHash && isHex(body.tipBlockHash) ? body.tipBlockHash : null;
  const advanced = await advanceCursor({
    chainId: body.chainId,
    eventKey: body.eventKey as IndexedEventKey,
    sourceAddress,
    expectedCursorBlock: fromBlock - 1,
    toBlock,
    tipBlockHash: tip,
  });

  return {
    inserted,
    skipped: rows.length - inserted,
    cursorBlock: advanced.cursorBlock,
  };
}
