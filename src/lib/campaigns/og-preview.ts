import "server-only";

import { getAddress, isAddress } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import { getId20Markets } from "@/lib/markets/id20";
import { getCampaignMetaPreferAppChain } from "@/lib/storage/campaigns";
import { shortAddress } from "@/lib/web3/format";

/**
 * Facts safe for share cards: name, market, seats.
 * Never include reward amounts or live balances (yield-funded).
 */
export type CampaignOgPreview = {
  address: `0x${string}`;
  title: string;
  marketLabel: string | null;
  maxRecipients: number | null;
  hasMeta: boolean;
};

export async function getCampaignOgPreview(
  id: string,
): Promise<CampaignOgPreview | null> {
  if (!isAddress(id)) return null;
  const address = getAddress(id);
  const short = shortAddress(address);

  if (!isDatabaseConfigured()) {
    return {
      address,
      title: `Campaign ${short}`,
      marketLabel: null,
      maxRecipients: null,
      hasMeta: false,
    };
  }

  try {
    const meta = await getCampaignMetaPreferAppChain(address);
    if (!meta) {
      return {
        address,
        title: `Campaign ${short}`,
        marketLabel: null,
        maxRecipients: null,
        hasMeta: false,
      };
    }

    const market =
      meta.marketKey != null
        ? (getId20Markets().find((m) => m.key === meta.marketKey)?.label ??
          meta.marketKey)
        : null;

    return {
      address,
      title: meta.name.trim() || `Campaign ${short}`,
      marketLabel: market,
      maxRecipients: meta.maxRecipients,
      hasMeta: Boolean(meta.name.trim()),
    };
  } catch {
    return {
      address,
      title: `Campaign ${short}`,
      marketLabel: null,
      maxRecipients: null,
      hasMeta: false,
    };
  }
}
