import type { Address } from "viem";
import type { CampaignLocalMeta } from "./meta";

export type CampaignSummary = {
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

/** @deprecated Use CampaignSummary */
export type CreatedCampaign = CampaignSummary;

export type SponsorPosition = {
  tokenId: bigint;
  amount: bigint;
};

/** Campaign where the viewer holds live mPOS principal NFTs. */
export type SponsoredCampaign = CampaignSummary & {
  positionCount: number;
  sponsoredPrincipal: bigint;
  positions: SponsorPosition[];
};

export type AllocationEvent = {
  recipient: Address;
  amount: bigint;
  blockNumber: bigint;
  transactionHash: `0x${string}` | null;
};

export type CampaignDetail = CampaignSummary & {
  accruedYield: bigint;
  registry: Address;
  id20Symbol: string;
  id20Decimals: number;
  viewerShareOf: bigint;
  viewerId20Balance: bigint;
  viewerId20Allowance: bigint;
  viewerPositions: SponsorPosition[];
  recentAllocations: AllocationEvent[];
};
