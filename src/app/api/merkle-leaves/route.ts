import { NextResponse } from "next/server";
import { getAddress, isAddress } from "viem";
import {
  isMerkleStorageConfigured,
  listMerkleLeavesForAccount,
} from "@/lib/storage/merkle";

export async function GET(req: Request) {
  if (!isMerkleStorageConfigured()) {
    return NextResponse.json({ configured: false, leaves: [] });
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
  const campaign = url.searchParams.get("campaign");
  if (campaign && !isAddress(campaign)) {
    return NextResponse.json({ error: "campaign invalid" }, { status: 400 });
  }

  const leaves = await listMerkleLeavesForAccount({
    chainId,
    account: getAddress(account),
    campaign: campaign ? getAddress(campaign) : undefined,
  });

  return NextResponse.json({ configured: true, leaves });
}
