import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db";
import { ensureLifetimeRanks } from "@/lib/growth";
import { getAppChain, mezoMainnetChain, mezoTestnetChain } from "@/lib/web3/chains";

/** Hobby allows up to 60s; rank recompute may fetch block timestamps via RPC. */
export const maxDuration = 60;

function authorize(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization")?.trim() ?? "";
  if (header === `Bearer ${secret}`) return true;
  const url = new URL(request.url);
  return url.searchParams.get("secret") === secret;
}

async function run(request: Request) {
  if (!authorize(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured" },
      { status: 503 },
    );
  }

  const url = new URL(request.url);
  const chainRaw = url.searchParams.get("chainId");
  const chainIds =
    chainRaw != null && chainRaw !== ""
      ? [Number(chainRaw)]
      : [getAppChain().id, mezoTestnetChain.id, mezoMainnetChain.id].filter(
          (id, i, arr) => Number.isInteger(id) && arr.indexOf(id) === i,
        );

  const results = [];
  for (const chainId of chainIds) {
    if (chainId !== mezoTestnetChain.id && chainId !== mezoMainnetChain.id) {
      results.push({ chainId, error: "Unsupported chainId" });
      continue;
    }
    try {
      const result = await ensureLifetimeRanks(chainId, { force: true });
      results.push({ chainId, ...result });
    } catch (error) {
      results.push({
        chainId,
        error: error instanceof Error ? error.message : "Rank refresh failed",
      });
    }
  }

  return NextResponse.json({ ok: true, results });
}

/** Vercel Cron + manual: refresh Growth lifetime activity ranks. */
export async function GET(request: Request) {
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}
