import { NextResponse } from "next/server";
import { isAddress, type Hex } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import {
  getActiveGrowthCampaign,
  getOrCreateReferralCode,
  getReferralCodeForReferrer,
} from "@/lib/growth";
import { siteConfig } from "@/lib/site";
import {
  buildGrowthReferralCodeMessage,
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
  const base =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || siteConfig.url;
  return `${base.replace(/\/$/, "")}/r/${code}`;
}

/** GET /api/growth/code?wallet=&chainId= — existing code only (no create). */
export async function GET(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ configured: false, code: null });
    }
    const url = new URL(request.url);
    const wallet = url.searchParams.get("wallet")?.trim() ?? "";
    if (!isAddress(wallet)) {
      return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
    }
    const chainId = parseChainId(url.searchParams.get("chainId"));
    const row = await getReferralCodeForReferrer(wallet, chainId);
    if (!row) {
      return NextResponse.json({ configured: true, code: null });
    }
    return NextResponse.json({
      configured: true,
      code: row.code,
      url: referralUrl(row.code),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load referral code",
      },
      { status: 500 },
    );
  }
}

/** POST /api/growth/code — create or return referral code (wallet-signed). */
export async function POST(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json(
        { error: "DATABASE_URL is not configured" },
        { status: 503 },
      );
    }
    const body = (await request.json()) as {
      chainId?: number;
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

    const expected = buildGrowthReferralCodeMessage({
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

    const signer = await verifyWalletSignature({
      address,
      signature,
      message,
    });

    const campaign = await getActiveGrowthCampaign(chainId);
    if (!campaign) {
      return NextResponse.json(
        { error: "Growth campaign is not configured" },
        { status: 404 },
      );
    }

    const row = await getOrCreateReferralCode(signer, chainId);
    return NextResponse.json({
      configured: true,
      code: row.code,
      url: referralUrl(row.code),
      campaign,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to create referral code";
    const status = message.includes("not eligible") ? 403 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
