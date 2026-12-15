import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db";
import { listCursorsForChain } from "@/lib/index/cursors";
import { INDEX_ALLOWED_CHAIN_IDS } from "@/lib/index/types";
import { indexRowCounts } from "@/lib/index/query";
import { getAppChain } from "@/lib/web3/chains";

function parseChainId(raw: string | null): number {
  if (!raw) return getAppChain().id;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error("Invalid chainId");
  if (!(INDEX_ALLOWED_CHAIN_IDS as readonly number[]).includes(n)) {
    throw new Error(`chainId ${n} is not allowlisted`);
  }
  return n;
}

/**
 * GET /api/index/cursors?chainId=&counts=1
 * Returns shared contiguous cursors for all registered interests.
 * Auth model #1: read is open when DATABASE_URL is set.
 *
 * Campaign meta stub healing runs on create-event ingest, not on this read
 * path. Pass counts=1 only when row totals are needed (default skips them).
 */
export async function GET(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ configured: false, cursors: [], counts: null });
    }
    const url = new URL(request.url);
    const chainId = parseChainId(url.searchParams.get("chainId"));
    const wantCounts = url.searchParams.get("counts") === "1";

    const { cursors } = await listCursorsForChain(chainId);
    const counts = wantCounts ? await indexRowCounts(chainId) : null;

    return NextResponse.json(
      { configured: true, chainId, cursors, counts },
      {
        headers: {
          // Short private cache: sync clients still get fresh tips within a
          // couple of seconds without every mount paying a full DB round-trip.
          "Cache-Control": "private, max-age=2",
        },
      },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load index cursors",
      },
      { status: 500 },
    );
  }
}
