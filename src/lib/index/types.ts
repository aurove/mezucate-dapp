import type { Address, Hex } from "viem";

export const INDEX_EVENT_KEYS = [
  "campaign_created",
  "yield_allocated",
  "yield_claimed",
  "gauge_rewards_claimed",
  "campaign_inbound_transfer",
  "position_minted",
  "merkle_round_published",
  "merkle_claimed",
] as const;

export type IndexedEventKey = (typeof INDEX_EVENT_KEYS)[number];

export type IndexCursor = {
  eventKey: IndexedEventKey;
  sourceAddress: Address;
  fromBlock: number;
  cursorBlock: number;
  cursorBlockHash: string | null;
};

export type IngestLogRow = {
  blockNumber: number | string;
  txHash: Hex;
  logIndex: number;
  /** Contract that emitted the log (lowercase or checksum). */
  address: Address;
  args: Record<string, unknown>;
};

export type IngestRequest = {
  chainId: number;
  eventKey: IndexedEventKey;
  sourceAddress: Address;
  fromBlock: number;
  toBlock: number;
  tipBlockHash?: Hex | null;
  logs: IngestLogRow[];
};

export type IngestResult = {
  inserted: number;
  skipped: number;
  cursorBlock: number;
};

export const INDEX_ALLOWED_CHAIN_IDS = [31611, 31612] as const;

export const INDEX_INGEST_MAX_LOGS = 500;
