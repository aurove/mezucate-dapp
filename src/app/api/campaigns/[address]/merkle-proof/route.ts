import { NextResponse } from "next/server";
import { getAddress, isAddress } from "viem";
import {
  isMerkleStorageConfigured,
  listMerkleLeavesForAccount,
} from "@/lib/storage/merkle";

type Ctx = { params: Promise<{ address: string }> };

export async function GET(req: Request, ctx: Ctx) {
  if (!isMerkleStorageConfigured()) {
    return NextResponse.json({ configured: false, proof: null, proofs: [] });
  }
  const { address } = await ctx.params;
  if (!isAddress(address)) {
    return NextResponse.json({ error: "Invalid campaign address" }, { status: 400 });
  }
  const url = new URL(req.url);
  const chainId = Number(url.searchParams.get("chainId"));
  if (!Number.isSafeInteger(chainId) || chainId <= 0) {
    return NextResponse.json({ error: "chainId required" }, { status: 400 });
  }
  const account = url.searchParams.get("account");
  if (!account || !isAddress(account)) {
    return NextResponse.json({ error: "account required" }, { status: 400 });
  }
  const roundId = url.searchParams.get("roundId") ?? undefined;

  const proofs = await listMerkleLeavesForAccount({
    chainId,
    campaign: getAddress(address),
    account: getAddress(account),
    roundId: roundId ?? undefined,
  });

  return NextResponse.json({
    configured: true,
    proof: proofs[0] ?? null,
    proofs,
  });
}
