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
 * Batched campaign list: indexed create events ∪ off-chain meta.
 * Live principal/yield stay on-chain (client enrich).
 */
export async function GET(request: Request) {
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
    return NextResponse.json({
      configured: true,
      chainId,
      campaigns: rows.map((campaign) => ({
        ...campaign,
        createdAt: campaign.createdAt.toISOString(),
        updatedAt: campaign.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to list campaigns",
      500,
    );
  }
}
