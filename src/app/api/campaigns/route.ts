import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import { getAppChain } from "@/lib/web3/chains";
import { listCampaignMetas } from "@/lib/storage/campaigns";
import { normalizeAddress } from "@/lib/storage/addresses";

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function parseChainId(raw: string | null): number {
  if (!raw) return getAppChain().id;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error("Invalid chainId");
  }
  return n;
}

function parseLimit(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error("Invalid limit");
  }
  return n;
}

/**
 * Batched campaign list: indexed create events ∪ off-chain meta ∪ funds
 * snapshot (display cache). Client still enriches from chain and POSTs
 * `/api/campaigns/funds-snapshot` write-back.
 *
 * Latency note (issue #22): cold responses track Vercel↔Supabase eu-north-1
 * RTT (often ~400–800 ms per query). Warm path uses a 15 s in-process list
 * cache plus short CDN caching for the unfiltered public list.
 */
export async function GET(request: Request) {
  const started = Date.now();
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ configured: false, campaigns: [] });
    }

    const url = new URL(request.url);
    const chainId = parseChainId(url.searchParams.get("chainId"));
    const limit = parseLimit(url.searchParams.get("limit"));
    const creatorRaw = url.searchParams.get("creator");
    let creator: string | undefined;
    if (creatorRaw) {
      if (!isAddress(creatorRaw)) return jsonError("Invalid creator", 400);
      creator = normalizeAddress(creatorRaw);
    }

    const rows = await listCampaignMetas({ chainId, creator, limit });
    const elapsed = Date.now() - started;

    const headers = new Headers({
      "Server-Timing": `db;dur=${elapsed}`,
    });
    // Public Discover list is safe to edge-cache briefly; creator-filtered
    // lists stay private to the caller.
    if (!creator) {
      headers.set(
        "Cache-Control",
        "public, s-maxage=15, stale-while-revalidate=60",
      );
    } else {
      headers.set("Cache-Control", "private, max-age=5");
    }

    return NextResponse.json(
      {
        configured: true,
        chainId,
        campaigns: rows.map((campaign) => ({
          ...campaign,
          fundsUpdatedAt: campaign.fundsUpdatedAt?.toISOString() ?? null,
          createdAt: campaign.createdAt.toISOString(),
          updatedAt: campaign.updatedAt.toISOString(),
        })),
      },
      { headers },
    );
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to list campaigns",
      500,
    );
  }
}
