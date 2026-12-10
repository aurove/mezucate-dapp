import { verifyMessage, type Address, type Hex } from "viem";
import { addressesEqual, normalizeAddress } from "./addresses";

export type SignedWalletPayload = {
  address: string;
  signature: Hex;
  message: string;
};

export async function verifyWalletSignature(
  payload: SignedWalletPayload,
): Promise<Address> {
  const address = normalizeAddress(payload.address);
  const ok = await verifyMessage({
    address,
    message: payload.message,
    signature: payload.signature,
  });
  if (!ok) {
    throw new Error("Invalid wallet signature");
  }
  return address;
}

export function buildCampaignMetaMessage(input: {
  chainId: number;
  campaign: string;
  name: string;
  description: string;
  at: string;
}): string {
  return [
    "Mezucate campaign metadata",
    `Chain: ${input.chainId}`,
    `Campaign: ${normalizeAddress(input.campaign)}`,
    `Name: ${input.name.trim()}`,
    `Description: ${input.description.trim()}`,
    `At: ${input.at}`,
  ].join("\n");
}

export function buildContributionProofMessage(input: {
  chainId: number;
  campaign: string;
  epoch: number;
  title: string;
  summary: string;
  proofUrl: string;
  proofText: string;
  at: string;
}): string {
  return [
    "Mezucate contribution proof",
    `Chain: ${input.chainId}`,
    `Campaign: ${normalizeAddress(input.campaign)}`,
    `Epoch: ${input.epoch}`,
    `Title: ${input.title.trim()}`,
    `Summary: ${input.summary.trim()}`,
    `Proof URL: ${input.proofUrl.trim()}`,
    `Proof text: ${input.proofText.trim()}`,
    `At: ${input.at}`,
  ].join("\n");
}

export function assertSignerMatches(
  signer: Address,
  expected: string,
  label: string,
) {
  if (!addressesEqual(signer, expected)) {
    throw new Error(`${label} must be signed by ${expected}`);
  }
}

export function buildGrowthReferralCodeMessage(input: {
  chainId: number;
  wallet: string;
  at: string;
}): string {
  return [
    "Mezucate growth referral code",
    `Chain: ${input.chainId}`,
    `Wallet: ${normalizeAddress(input.wallet)}`,
    `At: ${input.at}`,
  ].join("\n");
}

export function buildGrowthAttributeMessage(input: {
  chainId: number;
  code: string;
  wallet: string;
  at: string;
}): string {
  return [
    "Mezucate growth referral attribution",
    `Chain: ${input.chainId}`,
    `Code: ${input.code.trim().toUpperCase()}`,
    `Wallet: ${normalizeAddress(input.wallet)}`,
    `At: ${input.at}`,
  ].join("\n");
}
