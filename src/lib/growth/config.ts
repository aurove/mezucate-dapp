import { isAddress, type Address } from "viem";
import { getAppChain } from "@/lib/web3/chains";

/**
 * Optional env bootstrap for the active Growth Campaign (avMEZOm).
 * Creator is taken from the linked on-chain campaign when registered;
 * `MEZUCATE_GROWTH_CREATOR` is only a bootstrap fallback before the create
 * event is indexed.
 */
export function growthEnvConfig(chainId = getAppChain().id): {
  chainId: number;
  campaignAddress: Address | null;
  creatorWallet: Address | null;
} {
  const campaignRaw = process.env.MEZUCATE_GROWTH_CAMPAIGN?.trim() ?? "";
  const creatorRaw = process.env.MEZUCATE_GROWTH_CREATOR?.trim() ?? "";
  return {
    chainId,
    campaignAddress: isAddress(campaignRaw) ? (campaignRaw as Address) : null,
    creatorWallet: isAddress(creatorRaw) ? (creatorRaw as Address) : null,
  };
}

export const REFERRAL_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const REFERRAL_CODE_LENGTH = 8;
export const REFERRAL_COOKIE = "mz_ref";
