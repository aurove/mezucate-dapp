import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db";
import { isIndexedEventKey } from "@/lib/index/registry";
import { queryIndexedEvents } from "@/lib/index/query";
import { INDEX_ALLOWED_CHAIN_IDS } from "@/lib/index/types";
import { getAppChain } from "@/lib/web3/chains";

type Ctx = { params: Promise<{ eventKey: string }> };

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
 * GET /api/index/events/[eventKey]?chainId=&creator=&recipient=&campaign=&vault=&to=&id20=&limit=
 * REST read path for wide projected tables (GraphQL also available via Supabase).
 */
export async function GET(request: Request, ctx: Ctx) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ configured: false, rows: [] });
    }
    const { eventKey } = await ctx.params;
    if (!isIndexedEventKey(eventKey)) {
      return NextResponse.json({ error: "Unknown eventKey" }, { status: 404 });
    }
    const url = new URL(request.url);
    const chainId = parseChainId(url.searchParams.get("chainId"));
    const limitRaw = url.searchParams.get("limit");
    const limit = limitRaw ? Number(limitRaw) : undefined;
    const epochRaw = url.searchParams.get("epoch");
    const epoch =
      epochRaw == null || epochRaw === "" ? undefined : Number(epochRaw);
    if (epoch != null && (!Number.isInteger(epoch) || epoch < 0)) {
      return NextResponse.json({ error: "Invalid epoch" }, { status: 400 });
    }

    const rows = await queryIndexedEvents(eventKey, {
      chainId,
      creator: url.searchParams.get("creator") ?? undefined,
      recipient: url.searchParams.get("recipient") ?? undefined,
      campaign: url.searchParams.get("campaign") ?? undefined,
      vault: url.searchParams.get("vault") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      id20: url.searchParams.get("id20") ?? undefined,
      epoch,
      limit,
    });

    return NextResponse.json({ configured: true, eventKey, chainId, rows });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to query index",
      },
      { status: 500 },
    );
  }
}
