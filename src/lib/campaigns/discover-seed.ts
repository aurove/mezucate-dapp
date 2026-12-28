import "server-only";

import { getAddress } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import { listCampaignMetas } from "@/lib/storage/campaigns";
import { getId20Markets } from "@/lib/markets/id20";
import { getAppChain, resolveAppChainEnv } from "@/lib/web3/chains";
import type { DiscoverSeedCampaign } from "./discover-types";

export type { DiscoverSeedCampaign } from "./discover-types";

function marketForId20(id20: string): { key: string | null; label: string } {
  const env = resolveAppChainEnv();
  const match = getId20Markets(env).find(
    (m) => m.id20.toLowerCase() === id20.toLowerCase(),
  );
  return match
    ? { key: match.key, label: match.label }
    : { key: null, label: "Id20 market" };
}

/**
 * Server-side Discover list for first HTML paint (meta + funds snapshot).
 * Client still multicalls chain and write-backs a fresher snapshot.
 */
export async function loadDiscoverSeed(
  chainId = getAppChain().id,
): Promise<DiscoverSeedCampaign[]> {
  if (!isDatabaseConfigured()) return [];
  try {
    const rows = await listCampaignMetas({ chainId });
    return rows.flatMap((row) => {
      if (!row.creator || !row.id20 || !row.gauge) {
        return [];
      }
      const id20 = getAddress(row.id20);
      const market = marketForId20(id20);
      const fundsReady = row.fundsUpdatedAt != null;
      return [
        {
          address: getAddress(row.address),
          creator: getAddress(row.creator),
          id20,
          gauge: getAddress(row.gauge),
          maxRecipients: row.maxRecipients ?? 0,
          name: row.name?.trim() ?? "",
          description: row.description?.trim() ?? "",
          marketKey: row.marketKey ?? market.key,
          marketLabel: market.label,
          createBlockNumber: row.createBlockNumber ?? 0,
          createdTxHash: row.createdTxHash,
          createdAt: row.createdAt.toISOString(),
          totalPrincipal: row.totalPrincipal ?? "0",
          allocatedYield: row.allocatedYield ?? "0",
          unallocatedYield: row.unallocatedYield ?? "0",
          fundsReady,
        } satisfies DiscoverSeedCampaign,
      ];
    });
  } catch {
    return [];
  }
}
