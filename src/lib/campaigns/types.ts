import type { Address } from "viem";
import type { CampaignLocalMeta } from "./meta";

export type CreatedCampaign = {
  address: Address;
  creator: Address;
  id20: Address;
  gauge: Address;
  maxRecipients: number;
  blockNumber: bigint;
  transactionHash: `0x${string}` | null;
  totalPrincipal: bigint;
  allocatedYield: bigint;
  unallocatedYield: bigint;
  marketLabel: string;
  marketKey: string | null;
  meta: CampaignLocalMeta | null;
};
