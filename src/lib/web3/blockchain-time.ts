import {
  getAppChain,
  mezoMainnetChain,
  mezoTestnetChain,
} from "./chains";

export type BlockchainTime = {
  chainId: number;
  blockNumber: number;
  /** Latest block timestamp in milliseconds since the Unix epoch. */
  timestampMs: number;
};

const latestListeners = new Set<() => void>();
let browserTime: BlockchainTime | null = null;
const inflight = new Map<number, Promise<BlockchainTime>>();
const historical = new Map<string, Promise<BlockchainTime>>();

function chainFor(chainId?: number) {
  if (chainId == null) return getAppChain();
  if (chainId === mezoTestnetChain.id) return mezoTestnetChain;
  if (chainId === mezoMainnetChain.id) return mezoMainnetChain;
  throw new Error(`Unsupported chain for blockchain time: ${chainId}`);
}

async function readBlock(
  chainId: number | undefined,
  blockNumber?: number,
): Promise<BlockchainTime> {
  const chain = chainFor(chainId);
  const tag =
    blockNumber == null ? "latest" : `0x${blockNumber.toString(16)}`;
  const response = await fetch(chain.rpcUrls.default.http[0], {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_getBlockByNumber",
      params: [tag, false],
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Failed to read blockchain time (HTTP ${response.status})`);
  }
  const data = (await response.json()) as {
    result?: { number?: string; timestamp?: string } | null;
    error?: { message?: string };
  };
  const block = data.result;
  if (
    data.error ||
    !block ||
    typeof block.timestamp !== "string" ||
    typeof block.number !== "string"
  ) {
    throw new Error(
      data.error?.message
        ? `Failed to read blockchain time: ${data.error.message}`
        : "Failed to read blockchain time",
    );
  }
  const seconds = Number(BigInt(block.timestamp));
  const number = Number(BigInt(block.number));
  if (!Number.isSafeInteger(seconds) || !Number.isSafeInteger(number)) {
    throw new Error("Invalid blockchain timestamp");
  }
  return { chainId: chain.id, blockNumber: number, timestampMs: seconds * 1000 };
}

/** Read the timestamp of the latest block. Never falls back to the system clock. */
export function getBlockchainTime(chainId?: number): Promise<BlockchainTime> {
  const id = chainFor(chainId).id;
  const pending = inflight.get(id);
  if (pending) return pending;

  const request = readBlock(id)
    .then((value) => {
      if (typeof window !== "undefined" && id === getAppChain().id) {
        browserTime = value;
        for (const listener of latestListeners) listener();
      }
      return value;
    })
    .finally(() => {
      inflight.delete(id);
    });
  inflight.set(id, request);
  return request;
}

export async function getBlockchainTimeMs(chainId?: number): Promise<number> {
  return (await getBlockchainTime(chainId)).timestampMs;
}

export async function getBlockchainDate(chainId?: number): Promise<Date> {
  return new Date(await getBlockchainTimeMs(chainId));
}

export async function getBlockchainSeconds(chainId?: number): Promise<number> {
  return Math.floor((await getBlockchainTimeMs(chainId)) / 1000);
}

export async function getBlockchainISOString(chainId?: number): Promise<string> {
  return (await getBlockchainDate(chainId)).toISOString();
}

/** Timestamp of the block in which a historical event occurred. */
export function getBlockTime(blockNumber: number, chainId?: number): Promise<BlockchainTime> {
  const id = chainFor(chainId).id;
  const key = `${id}:${blockNumber}`;
  const cached = historical.get(key);
  if (cached) return cached;
  if (historical.size >= 2000) {
    const first = historical.keys().next().value;
    if (first !== undefined) historical.delete(first);
  }
  const request = readBlock(id, blockNumber).catch((error) => {
    historical.delete(key);
    throw error;
  });
  historical.set(key, request);
  return request;
}

export function getBrowserBlockchainTime(): BlockchainTime | null {
  return typeof window === "undefined" ? null : browserTime;
}

let stopPolling: (() => void) | null = null;

export function subscribeBlockchainTime(listener: () => void): () => void {
  latestListeners.add(listener);
  if (typeof window !== "undefined" && !stopPolling) {
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      void getBlockchainTime().catch(() => {
        // Keep the last observed block; actions fetch again and report errors.
      });
    };
    refresh();
    const timer = window.setInterval(refresh, 5_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    stopPolling = () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }
  return () => {
    latestListeners.delete(listener);
    if (latestListeners.size === 0 && stopPolling) {
      stopPolling();
      stopPolling = null;
    }
  };
}
