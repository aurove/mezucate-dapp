import type { PublicClient } from "viem";

/**
 * Mezo public RPCs reject eth_getLogs when `[from, to]` distance exceeds 10_000.
 * Chunk inclusive ranges so each request stays within that limit.
 */
export const MEZO_GET_LOGS_MAX_SPAN = BigInt(10_000);

type GetLogsParams = Parameters<PublicClient["getLogs"]>[0];

function resolveChunkSize(chunkSize?: bigint) {
  if (chunkSize != null && chunkSize > BigInt(0)) return chunkSize;
  return MEZO_GET_LOGS_MAX_SPAN;
}

export async function getLogsChunked(
  publicClient: PublicClient,
  params: GetLogsParams & {
    fromBlock: bigint;
    toBlock?: bigint | "latest";
    chunkSize?: bigint;
  },
) {
  const { chunkSize: chunkSizeOpt, ...logParams } = params;
  const chunkSize = resolveChunkSize(chunkSizeOpt);
  const latest =
    logParams.toBlock == null || logParams.toBlock === "latest"
      ? await publicClient.getBlockNumber()
      : logParams.toBlock;

  if (latest < logParams.fromBlock) return [];

  const logs: Awaited<ReturnType<PublicClient["getLogs"]>> = [];
  let fromBlock = logParams.fromBlock;

  while (fromBlock <= latest) {
    const chunkEnd = fromBlock + chunkSize - BigInt(1);
    const toBlock = chunkEnd > latest ? latest : chunkEnd;
    const chunk = await publicClient.getLogs({
      ...logParams,
      fromBlock,
      toBlock,
    });
    logs.push(...chunk);
    fromBlock = toBlock + BigInt(1);
  }

  return logs;
}

/** Short, wrap-friendly message for campaign list / detail error panels. */
export function formatRpcError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (/maximum \[from, to\] blocks distance/i.test(raw)) {
    return "Mezo RPC rejected the log scan because the block range was too wide.";
  }
  if (/HTTP request failed/i.test(raw)) {
    return "Could not reach the Mezo RPC. Check your connection and try again.";
  }
  if (/failed to fetch|networkerror|fetch failed/i.test(raw)) {
    return "Network error talking to the Mezo RPC. Try again in a moment.";
  }
  const firstLine = (raw.split("\n")[0] ?? raw).trim();
  if (firstLine.length <= 160) return firstLine;
  return `${firstLine.slice(0, 157)}…`;
}
