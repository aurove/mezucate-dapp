import { getBlockchainSeconds } from "@/lib/web3/blockchain-time";
import { NextResponse } from "next/server";
import { currentEpoch, formatEpochWindow } from "@/lib/epochs";
import { isDatabaseConfigured } from "@/lib/db";
import { getActiveGrowthCampaign } from "@/lib/growth";
import { getAppChain } from "@/lib/web3/chains";

function parseChainId(raw: string | null): number {
  if (!raw) return getAppChain().id;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error("Invalid chainId");
  return n;
}

/** GET /api/growth?chainId= — active Growth Campaign config + epoch. */
export async function GET(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({
        configured: false,
        campaign: null,
        epoch: currentEpoch(await getBlockchainSeconds()),
      });
    }
    const url = new URL(request.url);
    const chainId = parseChainId(url.searchParams.get("chainId"));
    const campaign = await getActiveGrowthCampaign(chainId);
    const epoch = currentEpoch(await getBlockchainSeconds());
    return NextResponse.json({
      configured: true,
      campaign,
      epoch,
      epochWindow: formatEpochWindow(epoch),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load growth campaign",
      },
      { status: 500 },
    );
  }
}
