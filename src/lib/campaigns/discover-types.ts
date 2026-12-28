/** Serializable Discover seed for RSC → client hydration (no bigints). */
export type DiscoverSeedCampaign = {
  address: string;
  creator: string;
  id20: string;
  gauge: string;
  maxRecipients: number;
  name: string;
  description: string;
  marketKey: string | null;
  marketLabel: string;
  createBlockNumber: number;
  createdTxHash: string | null;
  createdAt?: string;
  /** Display-cache funds (uint decimal strings); empty when never snapshotted. */
  totalPrincipal: string;
  allocatedYield: string;
  unallocatedYield: string;
  /** True when Postgres has a funds snapshot for this campaign. */
  fundsReady: boolean;
};
