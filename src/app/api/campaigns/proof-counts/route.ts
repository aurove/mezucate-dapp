import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import { getAppChain } from "@/lib/web3/chains";
import { countContributionProofsByCampaigns } from "@/lib/storage/campaigns";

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

/**
 * GET /api/campaigns/proof-counts?chainId=&campaigns=0x…,0x…
 * Returns total per-epoch proof submission counts keyed by lowercase address.
 */
export async function GET(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ configured: false, counts: {} });
    }

    const url = new URL(request.url);
    const chainId = parseChainId(url.searchParams.get("chainId"));
    const raw = url.searchParams.get("campaigns") ?? "";
    const campaigns = [
      ...new Set(
        raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ];
    if (campaigns.length === 0) {
      return NextResponse.json({ configured: true, chainId, counts: {} });
    }
    if (campaigns.length > 100) {
      return jsonError("Too many campaigns (max 100)", 400);
    }
    for (const address of campaigns) {
      if (!isAddress(address)) {
        return jsonError(`Invalid campaign address: ${address}`, 400);
      }
    }

    const counts = await countContributionProofsByCampaigns({
      chainId,
      campaigns,
    });

    return NextResponse.json({
      configured: true,
      chainId,
      counts,
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to load proof counts",
      500,
    );
  }
}
