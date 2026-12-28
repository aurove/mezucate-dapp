import "server-only";

import { eq } from "drizzle-orm";
import {
  createPublicClient,
  getAddress,
  http,
  isAddress,
  isHex,
  type AbiEvent,
  type Address,
  type Hex,
} from "viem";
import {
  db,
  idxCampaignCreated,
  idxCampaignInboundTransfer,
  idxGaugeRewardsClaimed,
  idxMerkleClaimed,
  idxMerkleRoundPublished,
  idxPositionMinted,
  idxYieldAllocated,
  idxYieldClaimed,
} from "@/lib/db";
import { currentEpoch } from "@/lib/epochs";
import { storageAddressKey } from "@/lib/storage/addresses";
import { linkCampaignMetaToCreateEvent } from "@/lib/storage/campaigns";
import { mezoMainnetChain, mezoTestnetChain } from "@/lib/web3/chains";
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
 * - RPC verification of every submitted event and canonical server-side reads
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
  if (!Number.isSafeInteger(n) || n < 0) {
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
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
    return value.toString();
  }
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  throw new Error(`Invalid ${label}`);
}

function normalizedEventArgs(
  eventKey: IndexedEventKey,
  args: Record<string, unknown>,
): Record<string, string> {
  if (eventKey === "campaign_created") {
    return {
      campaign: storageAddressKey(requireAddress(args.campaign, "args.campaign")),
      id20: storageAddressKey(requireAddress(args.id20, "args.id20")),
      gauge: storageAddressKey(requireAddress(args.gauge, "args.gauge")),
      maxRecipients:
        args.maxRecipients == null
          ? "0"
          : uintToNumericString(args.maxRecipients, "args.maxRecipients"),
      creator: storageAddressKey(requireAddress(args.creator, "args.creator")),
      salt: requireHex(args.salt, "args.salt").toLowerCase(),
    };
  }
  if (eventKey === "yield_allocated" || eventKey === "yield_claimed") {
    return {
      recipient: storageAddressKey(requireAddress(args.recipient, "args.recipient")),
      amount: uintToNumericString(args.amount, "args.amount"),
    };
  }
  if (eventKey === "gauge_rewards_claimed") {
    return {
      caller: storageAddressKey(requireAddress(args.caller, "args.caller")),
      claimed: uintToNumericString(args.claimed, "args.claimed"),
      unallocatedYield: uintToNumericString(
        args.unallocatedYield,
        "args.unallocatedYield",
      ),
    };
  }
  if (eventKey === "campaign_inbound_transfer") {
    return {
      from: storageAddressKey(requireAddress(args.from, "args.from")),
      to: storageAddressKey(requireAddress(args.to, "args.to")),
      value: uintToNumericString(args.value, "args.value"),
    };
  }
  if (eventKey === "merkle_round_published") {
    return {
      roundId: uintToNumericString(args.roundId, "args.roundId"),
      root: requireHex(args.root, "args.root").toLowerCase(),
      totalAmount: uintToNumericString(args.totalAmount, "args.totalAmount"),
    };
  }
  if (eventKey === "merkle_claimed") {
    return {
      roundId: uintToNumericString(args.roundId, "args.roundId"),
      index: uintToNumericString(args.index, "args.index"),
      account: storageAddressKey(requireAddress(args.account, "args.account")),
      amount: uintToNumericString(args.amount, "args.amount"),
    };
  }
  return {
    tokenId: uintToNumericString(args.tokenId, "args.tokenId"),
    vault: storageAddressKey(requireAddress(args.vault, "args.vault")),
    to: storageAddressKey(requireAddress(args.to, "args.to")),
    amount: uintToNumericString(args.amount, "args.amount"),
  };
}

function eventIdentity(row: {
  blockNumber: number;
  logIndex: number;
}): string {
  return `${row.blockNumber}:${row.logIndex}`;
}

/**
 * Treat client-submitted rows as claims to check, not as data to trust. Query
 * the configured chain for the complete canonical event set in this range,
 * compare every submitted identity and payload, then return RPC-decoded rows
 * for storage. This also indexes events a caller omitted from its payload.
 */
async function verifyAndLoadCanonicalLogs(input: {
  chainId: number;
  eventKey: IndexedEventKey;
  sourceAddress: Address;
  fromBlock: number;
  toBlock: number;
  cursorBlock: number;
  cursorBlockHash: string | null;
  submittedRows: ReturnType<typeof normalizeIngestLogs>;
  tipBlockHash?: unknown;
}) {
  const chain = input.chainId === mezoTestnetChain.id ? mezoTestnetChain : mezoMainnetChain;
  const publicClient = createPublicClient({
    chain,
    transport: http(chain.rpcUrls.default.http[0]),
  });

  const actualChainId = await publicClient.getChainId();
  if (actualChainId !== input.chainId) {
    throw new Error(
      `Index RPC chain mismatch: expected ${input.chainId}, received ${actualChainId}.`,
    );
  }

  const latestBlock = await publicClient.getBlockNumber();
  if (BigInt(input.toBlock) > latestBlock) {
    throw new Error(`toBlock ${input.toBlock} is ahead of the RPC chain tip.`);
  }

  if (input.cursorBlockHash && input.cursorBlock >= 0) {
    const previousTip = await publicClient.getBlock({
      blockNumber: BigInt(input.cursorBlock),
    });
    if (previousTip.hash?.toLowerCase() !== input.cursorBlockHash.toLowerCase()) {
      throw new Error(
        `Reorg detected at indexed cursor block ${input.cursorBlock}; operator reconciliation is required before indexing can continue.`,
      );
    }
  }

  const toBlock = BigInt(input.toBlock);
  const tip = await publicClient.getBlock({ blockNumber: toBlock });
  if (!tip.hash) throw new Error(`RPC did not return a hash for block ${input.toBlock}.`);
  if (input.tipBlockHash != null) {
    if (typeof input.tipBlockHash !== "string" || !isHex(input.tipBlockHash)) {
      throw new Error("Invalid tipBlockHash");
    }
    if (tip.hash?.toLowerCase() !== input.tipBlockHash.toLowerCase()) {
      throw new Error(`tipBlockHash does not match canonical block ${input.toBlock}.`);
    }
  }

  const def = getIndexedEvent(
    input.eventKey,
    input.chainId,
    input.sourceAddress,
  );
  if (!def) throw new Error(`Unknown eventKey: ${input.eventKey}`);
  const rpcLogs = (await publicClient.getLogs({
    address: input.sourceAddress,
    event: def.abiEvent as AbiEvent,
    fromBlock: BigInt(input.fromBlock),
    toBlock,
    strict: true,
  })) as unknown as Array<{
    address: Address;
    blockNumber: bigint | null;
    logIndex: number | null;
    transactionHash: Hex | null;
    args?: Record<string, unknown>;
  }>;

  const canonicalByIdentity = new Map<string, ReturnType<typeof normalizeIngestLogs>[number]>();
  for (const log of rpcLogs) {
    if (log.blockNumber == null || log.logIndex == null || !log.transactionHash || !log.args) {
      throw new Error("RPC returned an incomplete event log; refusing to index it.");
    }
    const canonical = {
      blockNumber: Number(log.blockNumber),
      logIndex: log.logIndex,
      txHash: log.transactionHash.toLowerCase() as Hex,
      address: storageAddressKey(requireAddress(log.address, "RPC log address")),
      args: normalizedEventArgs(input.eventKey, log.args),
    };
    canonicalByIdentity.set(eventIdentity(canonical), canonical);
  }

  const submittedIdentities = new Set<string>();
  for (const submitted of input.submittedRows) {
    const identity = eventIdentity(submitted);
    if (submittedIdentities.has(identity)) {
      throw new Error(`Duplicate submitted event at ${identity}.`);
    }
    submittedIdentities.add(identity);

    const canonical = canonicalByIdentity.get(identity);
    if (
      !canonical ||
      canonical.txHash !== submitted.txHash ||
      canonical.address !== submitted.address ||
      JSON.stringify(canonical.args) !==
        JSON.stringify(normalizedEventArgs(input.eventKey, submitted.args))
    ) {
      throw new Error(`Submitted event at ${identity} does not match canonical chain logs.`);
    }
  }

  return {
    rows: [...canonicalByIdentity.values()].sort(
      (left, right) => left.blockNumber - right.blockNumber || left.logIndex - right.logIndex,
    ),
    tipBlockHash: tip.hash,
  };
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
    const maxRecipients =
      row.args.maxRecipients == null || row.args.maxRecipients === ""
        ? 0
        : Number(row.args.maxRecipients);
    if (!Number.isInteger(maxRecipients) || maxRecipients < 0) {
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

async function loadBlockTimestamps(
  chainId: number,
  blockNumbers: number[],
): Promise<Map<number, number>> {
  const unique = [...new Set(blockNumbers)].sort((a, b) => a - b);
  const out = new Map<number, number>();
  if (unique.length === 0) return out;

  const chain = chainId === mezoTestnetChain.id ? mezoTestnetChain : mezoMainnetChain;
  const publicClient = createPublicClient({
    chain,
    transport: http(chain.rpcUrls.default.http[0]),
  });

  for (const blockNumber of unique) {
    const block = await publicClient.getBlock({
      blockNumber: BigInt(blockNumber),
    });
    out.set(blockNumber, Number(block.timestamp));
  }
  return out;
}

async function upsertYieldClaimed(
  chainId: number,
  sourceAddress: string,
  rows: ReturnType<typeof normalizeIngestLogs>,
) {
  const timestamps = await loadBlockTimestamps(
    chainId,
    rows.map((row) => row.blockNumber),
  );

  let inserted = 0;
  for (const row of rows) {
    if (row.address !== sourceAddress) {
      throw new Error("YieldClaimed log.address must match sourceAddress");
    }
    const recipient = storageAddressKey(
      requireAddress(row.args.recipient, "args.recipient"),
    );
    const amount = uintToNumericString(row.args.amount, "args.amount");
    const blockTimestamp = timestamps.get(row.blockNumber);
    if (blockTimestamp == null) {
      throw new Error(`Missing block timestamp for block ${row.blockNumber}`);
    }
    const epoch = currentEpoch(blockTimestamp);

    const result = await db
      .insert(idxYieldClaimed)
      .values({
        chainId,
        txHash: row.txHash,
        logIndex: row.logIndex,
        blockNumber: row.blockNumber,
        blockTimestamp,
        epoch,
        campaign: sourceAddress,
        recipient,
        amount,
      })
      .onConflictDoNothing()
      .returning({ txHash: idxYieldClaimed.txHash });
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

async function upsertMerkleRoundPublished(
  chainId: number,
  sourceAddress: string,
  rows: ReturnType<typeof normalizeIngestLogs>,
) {
  let inserted = 0;
  for (const row of rows) {
    if (row.address !== sourceAddress) {
      throw new Error("MerkleRoundPublished log.address must match sourceAddress");
    }
    const roundId = uintToNumericString(row.args.roundId, "args.roundId");
    const root = requireHex(row.args.root, "args.root").toLowerCase();
    const totalAmount = uintToNumericString(
      row.args.totalAmount,
      "args.totalAmount",
    );

    const result = await db
      .insert(idxMerkleRoundPublished)
      .values({
        chainId,
        txHash: row.txHash,
        logIndex: row.logIndex,
        blockNumber: row.blockNumber,
        campaign: sourceAddress,
        roundId,
        root,
        totalAmount,
      })
      .onConflictDoNothing()
      .returning({ txHash: idxMerkleRoundPublished.txHash });
    if (result.length > 0) inserted += 1;
  }
  return inserted;
}

async function upsertMerkleClaimed(
  chainId: number,
  sourceAddress: string,
  rows: ReturnType<typeof normalizeIngestLogs>,
) {
  let inserted = 0;
  for (const row of rows) {
    if (row.address !== sourceAddress) {
      throw new Error("MerkleSettled log.address must match sourceAddress");
    }
    const roundId = uintToNumericString(row.args.roundId, "args.roundId");
    const leafIndex = uintToNumericString(row.args.index, "args.index");
    const account = storageAddressKey(
      requireAddress(row.args.account, "args.account"),
    );
    const amount = uintToNumericString(row.args.amount, "args.amount");

    const result = await db
      .insert(idxMerkleClaimed)
      .values({
        chainId,
        txHash: row.txHash,
        logIndex: row.logIndex,
        blockNumber: row.blockNumber,
        campaign: sourceAddress,
        roundId,
        leafIndex,
        account,
        amount,
      })
      .onConflictDoNothing()
      .returning({ txHash: idxMerkleClaimed.txHash });
    if (result.length > 0) inserted += 1;
  }
  return inserted;
}

async function upsertGaugeRewardsClaimed(
  chainId: number,
  sourceAddress: string,
  rows: ReturnType<typeof normalizeIngestLogs>,
) {
  const timestamps = await loadBlockTimestamps(
    chainId,
    rows.map((row) => row.blockNumber),
  );

  let inserted = 0;
  for (const row of rows) {
    if (row.address !== sourceAddress) {
      throw new Error("GaugeRewardsClaimed log.address must match sourceAddress");
    }
    const caller = storageAddressKey(
      requireAddress(row.args.caller, "args.caller"),
    );
    const claimed = uintToNumericString(row.args.claimed, "args.claimed");
    const unallocatedYield = uintToNumericString(
      row.args.unallocatedYield,
      "args.unallocatedYield",
    );
    const blockTimestamp = timestamps.get(row.blockNumber);
    if (blockTimestamp == null) {
      throw new Error(`Missing block timestamp for block ${row.blockNumber}`);
    }
    const epoch = currentEpoch(blockTimestamp);

    const result = await db
      .insert(idxGaugeRewardsClaimed)
      .values({
        chainId,
        txHash: row.txHash,
        logIndex: row.logIndex,
        blockNumber: row.blockNumber,
        blockTimestamp,
        epoch,
        campaign: sourceAddress,
        caller,
        claimed,
        unallocatedYield,
      })
      .onConflictDoNothing()
      .returning({ txHash: idxGaugeRewardsClaimed.txHash });
    if (result.length > 0) inserted += 1;
  }
  return inserted;
}

async function loadIndexedCampaignSet(chainId: number): Promise<Set<string>> {
  const rows = await db
    .select({ campaign: idxCampaignCreated.campaign })
    .from(idxCampaignCreated)
    .where(eq(idxCampaignCreated.chainId, chainId));
  return new Set(rows.map((r) => r.campaign));
}

async function upsertCampaignInboundTransfer(
  chainId: number,
  sourceAddress: string,
  rows: ReturnType<typeof normalizeIngestLogs>,
) {
  const campaigns = await loadIndexedCampaignSet(chainId);
  const candidateRows = rows.filter((row) => {
    if (row.address !== sourceAddress) {
      throw new Error(
        "Transfer log.address must match sourceAddress (avMEZOm Id20)",
      );
    }
    const to = storageAddressKey(requireAddress(row.args.to, "args.to"));
    return campaigns.has(to);
  });

  const timestamps = await loadBlockTimestamps(
    chainId,
    candidateRows.map((row) => row.blockNumber),
  );

  let inserted = 0;
  for (const row of candidateRows) {
    const campaign = storageAddressKey(requireAddress(row.args.to, "args.to"));
    const fromWallet = storageAddressKey(
      requireAddress(row.args.from, "args.from"),
    );
    const amount = uintToNumericString(row.args.value, "args.value");
    const blockTimestamp = timestamps.get(row.blockNumber);
    if (blockTimestamp == null) {
      throw new Error(`Missing block timestamp for block ${row.blockNumber}`);
    }
    const epoch = currentEpoch(blockTimestamp);

    const result = await db
      .insert(idxCampaignInboundTransfer)
      .values({
        chainId,
        txHash: row.txHash,
        logIndex: row.logIndex,
        blockNumber: row.blockNumber,
        blockTimestamp,
        epoch,
        campaign,
        fromWallet,
        amount,
        token: sourceAddress,
      })
      .onConflictDoNothing()
      .returning({ txHash: idxCampaignInboundTransfer.txHash });
    if (result.length > 0) inserted += 1;
  }
  return inserted;
}

export async function ingestEventBatch(
  body: IngestRequest,
): Promise<IngestResult> {
  requireIndexDatabase();
  assertAllowedChain(body.chainId);

  const sourceAddress = requireAddress(body.sourceAddress, "sourceAddress");
  const def = getIndexedEvent(body.eventKey, body.chainId, sourceAddress);
  if (!def) throw new Error(`Unknown eventKey: ${body.eventKey}`);

  const fromBlock = parseBlock(body.fromBlock, "fromBlock");
  const toBlock = parseBlock(body.toBlock, "toBlock");
  if (toBlock < fromBlock) throw new Error("toBlock must be >= fromBlock");
  if (toBlock - fromBlock > 10_000) {
    throw new Error("Ingest range exceeds the 10,000-block maximum span");
  }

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
  const submittedRows = normalizeIngestLogs(body.logs);
  for (const row of submittedRows) {
    if (row.blockNumber < fromBlock || row.blockNumber > toBlock) {
      throw new Error(
        `log block ${row.blockNumber} outside ingest range [${fromBlock}, ${toBlock}]`,
      );
    }
  }

  const canonical = await verifyAndLoadCanonicalLogs({
    chainId: body.chainId,
    eventKey: body.eventKey,
    sourceAddress,
    fromBlock,
    toBlock,
    cursorBlock: cursor.cursorBlock,
    cursorBlockHash: cursor.cursorBlockHash,
    submittedRows,
    tipBlockHash: body.tipBlockHash,
  });
  const rows = canonical.rows;

  let inserted = 0;
  if (body.eventKey === "campaign_created") {
    inserted = await upsertCampaignCreated(body.chainId, sourceKey, rows);
  } else if (body.eventKey === "yield_allocated") {
    inserted = await upsertYieldAllocated(body.chainId, sourceKey, rows);
  } else if (body.eventKey === "yield_claimed") {
    inserted = await upsertYieldClaimed(body.chainId, sourceKey, rows);
  } else if (body.eventKey === "gauge_rewards_claimed") {
    inserted = await upsertGaugeRewardsClaimed(body.chainId, sourceKey, rows);
  } else if (body.eventKey === "campaign_inbound_transfer") {
    inserted = await upsertCampaignInboundTransfer(
      body.chainId,
      sourceKey,
      rows,
    );
  } else if (body.eventKey === "position_minted") {
    inserted = await upsertPositionMinted(body.chainId, sourceKey, rows);
  } else if (body.eventKey === "merkle_round_published") {
    inserted = await upsertMerkleRoundPublished(body.chainId, sourceKey, rows);
  } else if (body.eventKey === "merkle_claimed") {
    inserted = await upsertMerkleClaimed(body.chainId, sourceKey, rows);
  } else {
    throw new Error(`Ingest not implemented for ${body.eventKey}`);
  }

  const advanced = await advanceCursor({
    chainId: body.chainId,
    eventKey: body.eventKey as IndexedEventKey,
    sourceAddress,
    expectedCursorBlock: fromBlock - 1,
    toBlock,
    tipBlockHash: canonical.tipBlockHash,
  });

  return {
    inserted,
    skipped: rows.length - inserted,
    cursorBlock: advanced.cursorBlock,
  };
}
