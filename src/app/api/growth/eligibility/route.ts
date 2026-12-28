import { NextResponse } from "next/server";
import { isAddress, type Hex } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import { evaluateReferrerEligibility } from "@/lib/growth";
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

/**
 * GET /api/growth/eligibility — rejected.
 * Eligibility includes activity level / percentile; require a wallet-signed POST.
 */
export async function GET() {
  return NextResponse.json(
    {
      error:
        "Growth eligibility requires a wallet-signed POST (address, signature, message, at)",
    },
    { status: 401 },
  );
}

/**
 * POST /api/growth/eligibility
 * Body: { chainId?, address, signature, message, at }
 * Uses the same signed message shape as the growth dashboard.
 */
export async function POST(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({
        configured: false,
        eligible: false,
        reason: "storage_offline",
      });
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
      return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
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

    const eligibility = await evaluateReferrerEligibility(wallet, chainId);
    return NextResponse.json({ configured: true, ...eligibility });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to check eligibility";
    const status = /signature|expired|timestamp/i.test(message) ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
