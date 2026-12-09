import type { CampaignStatus } from "@/lib/app/mock-data";

/**
 * Campaign UI status from realtime vault funds.
 * Live = sponsors currently have principal deposited (`totalPrincipal > 0`).
 * New = no sponsor principal in the campaign right now.
 */
export function campaignStatusFromFunds(totalPrincipal: bigint): CampaignStatus {
  return totalPrincipal > BigInt(0) ? "Live" : "New";
}
