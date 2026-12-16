import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import { getAppChain } from "@/lib/web3/chains";
import {
  CAMPAIGN_FUNDS_SNAPSHOT_MAX_BATCH,
  upsertCampaignFundsSnapshot,
  type CampaignFundsSnapshotInput,
} from "@/lib/storage/campaigns";

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

/**
 * POST /api/campaigns/funds-snapshot
 *
 * Display-cache write-back after client on-chain enrich. Open (no wallet
 * signature); only updates campaigns that already exist in Postgres / index.
 * Not used for payouts or allocation.
 */
export async function POST(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return jsonError("DATABASE_URL is not configured", 503);
    }

    const body = (await request.json()) as {
      chainId?: number;
      campaigns?: Array<{
        address?: string;
        totalPrincipal?: string;
        allocatedYield?: string;
        unallocatedYield?: string;
        accruedYield?: string | null;
        registry?: string | null;
        id20Symbol?: string | null;
        id20Decimals?: number | null;
      }>;
    };

    const chainId = body.chainId ?? getAppChain().id;
    if (!Number.isInteger(chainId) || chainId <= 0) {
      return jsonError("Invalid chainId", 400);
    }
    if (!Array.isArray(body.campaigns) || body.campaigns.length === 0) {
      return jsonError("campaigns array is required", 400);
    }
    if (body.campaigns.length > CAMPAIGN_FUNDS_SNAPSHOT_MAX_BATCH) {
      return jsonError(
        `Batch exceeds ${CAMPAIGN_FUNDS_SNAPSHOT_MAX_BATCH} campaigns`,
        400,
      );
    }

    const campaigns: CampaignFundsSnapshotInput[] = [];
    for (const row of body.campaigns) {
      if (!row?.address || !isAddress(row.address)) {
        return jsonError("Invalid campaign address", 400);
      }
      if (
        row.totalPrincipal == null ||
        row.allocatedYield == null ||
        row.unallocatedYield == null
      ) {
        return jsonError(
          "totalPrincipal, allocatedYield, and unallocatedYield are required",
          400,
        );
      }
      campaigns.push({
        address: row.address,
        totalPrincipal: String(row.totalPrincipal),
        allocatedYield: String(row.allocatedYield),
        unallocatedYield: String(row.unallocatedYield),
        accruedYield:
          row.accruedYield == null ? null : String(row.accruedYield),
        registry: row.registry ?? null,
        id20Symbol: row.id20Symbol ?? null,
        id20Decimals: row.id20Decimals ?? null,
      });
    }

    const result = await upsertCampaignFundsSnapshot({ chainId, campaigns });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to save funds snapshot";
    const status = /Invalid|exceeds|required/i.test(message) ? 400 : 500;
    return jsonError(message, status);
  }
}
