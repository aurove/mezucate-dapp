import type { Address } from "viem";

export type CampaignLocalMeta = {
  name: string;
  description: string;
  market: string;
  createdAt: number;
  txHash: string | null;
};

export function campaignMetaStorageKey(campaign: Address | string) {
  return `mz:campaign-meta:${campaign.toLowerCase()}`;
}

export function readCampaignLocalMeta(
  campaign: Address | string,
): CampaignLocalMeta | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(campaignMetaStorageKey(campaign));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CampaignLocalMeta>;
    if (!parsed || typeof parsed.name !== "string") return null;
    return {
      name: parsed.name,
      description:
        typeof parsed.description === "string" ? parsed.description : "",
      market: typeof parsed.market === "string" ? parsed.market : "",
      createdAt:
        typeof parsed.createdAt === "number" ? parsed.createdAt : Date.now(),
      txHash: typeof parsed.txHash === "string" ? parsed.txHash : null,
    };
  } catch {
    return null;
  }
}

export function writeCampaignLocalMeta(
  campaign: Address | string,
  meta: CampaignLocalMeta,
) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      campaignMetaStorageKey(campaign),
      JSON.stringify(meta),
    );
  } catch {
    /* ignore quota / private mode */
  }
}
