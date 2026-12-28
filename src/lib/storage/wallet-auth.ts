import {
  createPublicClient,
  http,
  type Address,
  type Hex,
} from "viem";
import {
  getAppChain,
  mezoMainnetChain,
  mezoTestnetChain,
} from "@/lib/web3/chains";
import { getBlockchainTimeMs } from "@/lib/web3/blockchain-time";
import { addressesEqual, normalizeAddress } from "./addresses";

export type SignedWalletPayload = {
  address: string;
  signature: Hex;
  message: string;
  /** Optional; defaults to the app chain. Used for ERC-1271 / ERC-6492 checks. */
  chainId?: number;
};

function publicClientForChain(chainId?: number) {
  const chain =
    chainId === mezoTestnetChain.id
      ? mezoTestnetChain
      : chainId === mezoMainnetChain.id
        ? mezoMainnetChain
        : getAppChain();
  return createPublicClient({
    chain,
    transport: http(chain.rpcUrls.default.http[0]),
  });
}

/**
 * Verify a wallet signature for EOAs and smart accounts (ERC-1271 / ERC-6492)
 * via the chain client's `verifyMessage`.
 */
export async function verifyWalletSignature(
  payload: SignedWalletPayload,
): Promise<Address> {
  const address = normalizeAddress(payload.address);
  const client = publicClientForChain(payload.chainId);
  let ok = false;
  try {
    ok = await client.verifyMessage({
      address,
      message: payload.message,
      signature: payload.signature,
    });
  } catch {
    ok = false;
  }
  if (!ok) {
    throw new Error("Invalid wallet signature");
  }
  return address;
}

export function buildMerkleRoundMessage(input: {
  chainId: number;
  campaign: string;
  roundId: string;
  root: string;
  total: string;
  at: string;
}): string {
  return [
    "Mezucate Merkle reward round",
    `Chain: ${input.chainId}`,
    `Campaign: ${normalizeAddress(input.campaign)}`,
    `Round: ${input.roundId}`,
    `Root: ${input.root.toLowerCase()}`,
    `Total: ${input.total}`,
    `At: ${input.at}`,
  ].join("\n");
}

export function buildCampaignMetaMessage(input: {
  chainId: number;
  campaign: string;
  name: string;
  description: string;
  at: string;
  migratedTo?: string | null;
  migratedFrom?: string | null;
  migrationNotice?: string | null;
}): string {
  const lines = [
    "Mezucate campaign metadata",
    `Chain: ${input.chainId}`,
    `Campaign: ${normalizeAddress(input.campaign)}`,
    `Name: ${input.name.trim()}`,
    `Description: ${input.description.trim()}`,
  ];
  const hasMigration =
    input.migratedTo !== undefined ||
    input.migratedFrom !== undefined ||
    input.migrationNotice !== undefined;
  if (hasMigration) {
    lines.push(
      `Migrated to: ${input.migratedTo ? normalizeAddress(input.migratedTo) : ""}`,
      `Migrated from: ${input.migratedFrom ? normalizeAddress(input.migratedFrom) : ""}`,
      `Migration notice: ${(input.migrationNotice ?? "").trim()}`,
    );
  }
  lines.push(`At: ${input.at}`);
  return lines.join("\n");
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

export function buildGrowthDashboardMessage(input: {
  chainId: number;
  wallet: string;
  at: string;
}): string {
  return [
    "Mezucate growth dashboard",
    `Chain: ${input.chainId}`,
    `Wallet: ${normalizeAddress(input.wallet)}`,
    `At: ${input.at}`,
  ].join("\n");
}

/** Default max age for signed growth dashboard / eligibility reads. */
export const GROWTH_READ_SIGNATURE_MAX_AGE_MS = 15 * 60 * 1000;

/**
 * Reject stale or future `at` timestamps on signed read requests.
 * Allows 60s clock skew into the future.
 */
export async function assertSignedAtFresh(
  at: string,
  maxAgeMs = GROWTH_READ_SIGNATURE_MAX_AGE_MS,
) {
  const ts = Date.parse(at);
  if (!Number.isFinite(ts)) {
    throw new Error("Invalid signature timestamp");
  }
  const now = await getBlockchainTimeMs();
  if (ts > now + 60_000) {
    throw new Error("Signature timestamp is in the future");
  }
  if (now - ts > maxAgeMs) {
    throw new Error("Signature expired; sign again");
  }
}
