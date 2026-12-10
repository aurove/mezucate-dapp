import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import { evaluateReferrerEligibility } from "@/lib/growth";
import { getAppChain } from "@/lib/web3/chains";

function parseChainId(raw: string | null): number {
  if (!raw) return getAppChain().id;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error("Invalid chainId");
  return n;
}

/** GET /api/growth/eligibility?wallet=&chainId= */
export async function GET(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({
        configured: false,
        eligible: false,
        reason: "storage_offline",
      });
    }
    const url = new URL(request.url);
    const wallet = url.searchParams.get("wallet")?.trim() ?? "";
    if (!isAddress(wallet)) {
      return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
    }
    const chainId = parseChainId(url.searchParams.get("chainId"));
    const eligibility = await evaluateReferrerEligibility(wallet, chainId);
    return NextResponse.json({ configured: true, ...eligibility });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to check eligibility",
      },
      { status: 500 },
    );
  }
}
