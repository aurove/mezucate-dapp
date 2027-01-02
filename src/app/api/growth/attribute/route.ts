import { NextResponse } from "next/server";
import { getAddress, isAddress, type Hex } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import { attributeReferral, getReferralByReferred } from "@/lib/growth";
import {
  assertSignedAtFresh,
  buildGrowthAttributeMessage,
  verifyWalletSignature,
} from "@/lib/storage/wallet-auth";
import { getAppChain } from "@/lib/web3/chains";

function parseChainId(raw: unknown): number {
  if (raw == null || raw === "") return getAppChain().id;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error("Invalid chainId");
  return n;
}

/** GET /api/growth/attribute?wallet=&chainId= — existing attribution. */
export async function GET(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ configured: false, referral: null });
    }
    const url = new URL(request.url);
    const wallet = url.searchParams.get("wallet")?.trim() ?? "";
    if (!isAddress(wallet)) {
      return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
    }
    const chainId = parseChainId(url.searchParams.get("chainId"));
    const row = await getReferralByReferred(wallet, chainId);
    if (!row) {
      return NextResponse.json({ configured: true, referral: null });
    }
    return NextResponse.json({
      configured: true,
      referral: {
        referrer: getAddress(row.referrer),
        referred: getAddress(row.referred),
        status: row.status,
        attributedAt: row.attributedAt.toISOString(),
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load attribution",
      },
      { status: 500 },
    );
  }
}

/** POST /api/growth/attribute — attribute new user to a referral code. */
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
      code?: string;
      at?: string;
      address?: string;
      signature?: Hex;
      message?: string;
    };

    const chainId = parseChainId(body.chainId);
    const code = body.code?.trim().toUpperCase() ?? "";
    const address = body.address?.trim() ?? "";
    const signature = body.signature;
    const message = body.message?.trim() ?? "";
    const at = body.at?.trim() ?? "";

    if (!code) {
      return NextResponse.json({ error: "code is required" }, { status: 400 });
    }
    if (!isAddress(address)) {
      return NextResponse.json({ error: "Invalid address" }, { status: 400 });
    }
    if (!signature || !message || !at) {
      return NextResponse.json(
        { error: "address, signature, message, and at are required" },
        { status: 400 },
      );
    }

    const expected = buildGrowthAttributeMessage({
      chainId,
      code,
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

    const signer = await verifyWalletSignature({
      address,
      signature,
      message,
      chainId,
    });

    const row = await attributeReferral({
      code,
      referred: signer,
      chainId,
    });

    return NextResponse.json({
      configured: true,
      referral: {
        referrer: getAddress(row.referrer),
        referred: getAddress(row.referred),
        status: row.status,
        attributedAt: row.attributedAt.toISOString(),
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to attribute referral";
    const status = /signature|expired|timestamp/i.test(message)
      ? 401
      : message.includes("Only new") ||
          message.includes("already attributed") ||
          message.includes("yourself") ||
          message.includes("Invalid")
        ? 400
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
