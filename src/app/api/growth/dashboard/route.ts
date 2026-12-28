import { getBlockchainSeconds } from "@/lib/web3/blockchain-time";
import { NextResponse } from "next/server";
import { isAddress, type Hex } from "viem";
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
import {
  assertSignedAtFresh,
  buildGrowthDashboardMessage,
  verifyWalletSignature,
} from "@/lib/storage/wallet-auth";
import { getAppChain } from "@/lib/web3/chains";

function parseChainId(raw: unknown): number {
  if (raw == null || raw === "") return getAppChain().id;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error("Invalid chainId");
  return n;
}

function referralUrl(code: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL?.trim() || siteConfig.url;
  return `${base.replace(/\/$/, "")}/r/${code}`;
}

/**
 * GET /api/growth/dashboard — rejected.
 * Private referrer stats require a wallet-signed POST.
 */
export async function GET() {
  return NextResponse.json(
    {
      error:
        "Growth dashboard requires a wallet-signed POST (address, signature, message, at)",
    },
    { status: 401 },
  );
}

/**
 * POST /api/growth/dashboard
 * Referrer dashboard stats for the Growth Campaign (wallet-signed).
 * Body: { chainId?, epoch?, address, signature, message, at }
 */
export async function POST(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({
        configured: false,
        campaign: null,
        epoch: currentEpoch(await getBlockchainSeconds()),
      });
    }

    const body = (await request.json()) as {
      chainId?: number;
      epoch?: number | string;
      at?: string;
      address?: string;
      signature?: Hex;
      message?: string;
    };

    const chainId = parseChainId(body.chainId);
    const address = body.address?.trim() ?? "";
    const signature = body.signature;
    const message = body.message?.trim() ?? "";
    const at = body.at?.trim() ?? "";

    if (!isAddress(address)) {
      return NextResponse.json({ error: "Invalid address" }, { status: 400 });
    }
    if (!signature || !message || !at) {
      return NextResponse.json(
        { error: "address, signature, message, and at are required" },
        { status: 400 },
      );
    }

    const expected = buildGrowthDashboardMessage({
      chainId,
      wallet: address,
      at,
    });
    if (message !== expected) {
      return NextResponse.json(
        { error: "Signed message does not match payload" },
        { status: 400 },
      );
    }

    try {
      await assertSignedAtFresh(at);
    } catch (error) {
      return NextResponse.json(
        {
          error:
            error instanceof Error ? error.message : "Signature expired",
        },
        { status: 401 },
      );
    }

    const wallet = await verifyWalletSignature({
      address,
      signature,
      message,
      chainId,
    });

    const epochRaw = body.epoch;
    const epoch =
      epochRaw == null || epochRaw === ""
        ? currentEpoch(await getBlockchainSeconds())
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
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load growth dashboard";
    const status = /signature|expired|timestamp/i.test(message) ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
