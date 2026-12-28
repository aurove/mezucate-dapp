import { getBlockchainSeconds } from "@/lib/web3/blockchain-time";
import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import { currentEpoch, formatEpochWindow } from "@/lib/epochs";
import {
  buildProportionalAllocation,
  getActiveGrowthCampaign,
  referrerActivityTotals,
} from "@/lib/growth";
import { addressesEqual } from "@/lib/storage/addresses";
import { getAppChain } from "@/lib/web3/chains";

function parseChainId(raw: string | null): number {
  if (!raw) return getAppChain().id;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error("Invalid chainId");
  return n;
}

/**
 * GET /api/growth/allocation-preview?creator=&chainId=&epoch=&rewardPool=&maxRecipients=
 * Proportional ballot for the whitelisted Growth Campaign creator.
 */
export async function GET(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ configured: false });
    }

    const url = new URL(request.url);
    const creator = url.searchParams.get("creator")?.trim() ?? "";
    if (!isAddress(creator)) {
      return NextResponse.json({ error: "Invalid creator" }, { status: 400 });
    }

    const chainId = parseChainId(url.searchParams.get("chainId"));
    const campaign = await getActiveGrowthCampaign(chainId);
    if (!campaign) {
      return NextResponse.json(
        { error: "Growth campaign is not configured" },
        { status: 404 },
      );
    }
    if (!addressesEqual(creator, campaign.creatorWallet)) {
      return NextResponse.json(
        { error: "Only the whitelisted growth creator can preview allocation" },
        { status: 403 },
      );
    }

    const epochRaw = url.searchParams.get("epoch");
    const epoch =
      epochRaw == null || epochRaw === ""
        ? currentEpoch(await getBlockchainSeconds())
        : Number(epochRaw);
    if (!Number.isInteger(epoch) || epoch < 0) {
      return NextResponse.json({ error: "Invalid epoch" }, { status: 400 });
    }

    const rewardPoolRaw = url.searchParams.get("rewardPool") ?? "0";
    if (!/^\d+$/.test(rewardPoolRaw)) {
      return NextResponse.json({ error: "Invalid rewardPool" }, { status: 400 });
    }
    const rewardPool = BigInt(rewardPoolRaw);

    const maxRaw = url.searchParams.get("maxRecipients");
    const maxRecipients =
      maxRaw == null || maxRaw === "" ? 8 : Number(maxRaw);
    if (!Number.isInteger(maxRecipients) || maxRecipients < 1) {
      return NextResponse.json(
        { error: "Invalid maxRecipients" },
        { status: 400 },
      );
    }

    const totals = await referrerActivityTotals({ chainId, epoch });
    const ballot = buildProportionalAllocation({
      referrers: totals.map((t) => ({
        referrer: t.referrer,
        activity: t.activity,
      })),
      rewardPool,
      maxRecipients,
    });

    return NextResponse.json({
      configured: true,
      campaign,
      epoch,
      epochWindow: formatEpochWindow(epoch),
      rewardPool: rewardPool.toString(),
      totalReferralActivity: ballot.totalActivity,
      referrers: totals.map((t) => ({
        referrer: t.referrer,
        activity: t.activity.toString(),
        referralCount: t.referralCount,
      })),
      recipients: ballot.recipients,
      amounts: ballot.amounts,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to build allocation preview",
      },
      { status: 500 },
    );
  }
}
