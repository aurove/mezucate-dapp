import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db";
import { listCursorsForChain } from "@/lib/index/cursors";
import { INDEX_ALLOWED_CHAIN_IDS } from "@/lib/index/types";
import { indexRowCounts } from "@/lib/index/query";
import { ensureCampaignsSubscribedToCreateEvents } from "@/lib/storage/campaigns";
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
 * GET /api/index/cursors?chainId=
 * Returns shared contiguous cursors for all registered interests.
 * Auth model #1: read is open when DATABASE_URL is set.
 */
export async function GET(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ configured: false, cursors: [], counts: null });
    }
    const chainId = parseChainId(
      new URL(request.url).searchParams.get("chainId"),
    );
    const { cursors } = await listCursorsForChain(chainId);
    // Heal subscriber stubs for creates ingested before stub-on-ingest existed.
    await ensureCampaignsSubscribedToCreateEvents(chainId).catch(() => 0);
    const counts = await indexRowCounts(chainId);
    return NextResponse.json({ configured: true, chainId, cursors, counts });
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
