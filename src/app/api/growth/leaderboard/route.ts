import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import {
  GROWTH_LEADERBOARD_PAGE_SIZE,
  listGrowthLeaderboard,
} from "@/lib/growth/leaderboard";
import { getAppChain } from "@/lib/web3/chains";

function parseChainId(raw: string | null): number {
  if (!raw) return getAppChain().id;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error("Invalid chainId");
  return n;
}

function parsePage(raw: string | null): number {
  if (raw == null || raw === "") return 0;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new Error("Invalid page");
  return n;
}

function parsePageSize(raw: string | null): number {
  if (raw == null || raw === "") return GROWTH_LEADERBOARD_PAGE_SIZE;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new Error("Invalid pageSize");
  return n;
}

/** GET /api/growth/leaderboard?chainId=&page=&pageSize=&wallet= */
export async function GET(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({
        configured: false,
        total: 0,
        page: 0,
        pageSize: GROWTH_LEADERBOARD_PAGE_SIZE,
        pageCount: 1,
        rows: [],
        you: null,
      });
    }

    const url = new URL(request.url);
    const chainId = parseChainId(url.searchParams.get("chainId"));
    const page = parsePage(url.searchParams.get("page"));
    const pageSize = parsePageSize(url.searchParams.get("pageSize"));
    const walletRaw = url.searchParams.get("wallet")?.trim() ?? "";
    if (walletRaw && !isAddress(walletRaw)) {
      return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
    }

    const leaderboard = await listGrowthLeaderboard({
      chainId,
      page,
      pageSize,
      wallet: walletRaw || null,
    });

    return NextResponse.json({
      configured: true,
      ...leaderboard,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load growth leaderboard",
      },
      { status: 500 },
    );
  }
}
