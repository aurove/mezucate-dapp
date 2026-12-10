import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import { currentEpoch, formatEpochWindow } from "@/lib/epochs";
import {
  evaluateReferrerEligibility,
  getActiveGrowthCampaign,
  getReferralCodeForReferrer,
  listReferralsForReferrer,
  referrerActivityTotals,
} from "@/lib/growth";
import { siteConfig } from "@/lib/site";
import { getAppChain } from "@/lib/web3/chains";

function parseChainId(raw: string | null): number {
  if (!raw) return getAppChain().id;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error("Invalid chainId");
  return n;
}

function referralUrl(code: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL?.trim() || siteConfig.url;
  return `${base.replace(/\/$/, "")}/r/${code}`;
}

/**
 * GET /api/growth/dashboard?wallet=&chainId=&epoch=
 * Referrer dashboard stats for the Growth Campaign.
 */
export async function GET(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({
        configured: false,
        campaign: null,
        epoch: currentEpoch(),
      });
    }

    const url = new URL(request.url);
    const wallet = url.searchParams.get("wallet")?.trim() ?? "";
    if (!isAddress(wallet)) {
      return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
    }
    const chainId = parseChainId(url.searchParams.get("chainId"));
    const epochRaw = url.searchParams.get("epoch");
    const epoch =
      epochRaw == null || epochRaw === ""
        ? currentEpoch()
        : Number(epochRaw);
    if (!Number.isInteger(epoch) || epoch < 0) {
      return NextResponse.json({ error: "Invalid epoch" }, { status: 400 });
    }

    const campaign = await getActiveGrowthCampaign(chainId);
    const eligibility = await evaluateReferrerEligibility(wallet, chainId);
    const codeRow = await getReferralCodeForReferrer(wallet, chainId);
    const activity = await listReferralsForReferrer({
      referrer: wallet,
      chainId,
      epoch,
    });
    const allTotals = await referrerActivityTotals({ chainId, epoch });
    const totalPoolActivity = allTotals.reduce(
      (acc, row) => acc + row.activity,
      BigInt(0),
    );
    const myActivity = BigInt(activity.totalClaimed);
    const shareBps =
      totalPoolActivity > BigInt(0)
        ? Number((myActivity * BigInt(10_000)) / totalPoolActivity)
        : 0;

    return NextResponse.json({
      configured: true,
      campaign,
      epoch,
      epochWindow: formatEpochWindow(epoch),
      eligibility,
      referralCode: codeRow
        ? { code: codeRow.code, url: referralUrl(codeRow.code) }
        : null,
      successfulReferrals: activity.successfulCount,
      referralActivity: activity.totalClaimed,
      estimatedShareBps: shareBps,
      referrals: activity.referrals,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load growth dashboard",
      },
      { status: 500 },
    );
  }
}
