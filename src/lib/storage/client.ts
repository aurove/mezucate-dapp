"use client";

import { getBlockchainISOString } from "@/lib/web3/blockchain-time";

import type { Address, Hex, WalletClient } from "viem";
import {
  buildCampaignMetaMessage,
  buildContributionProofMessage,
  buildMerkleRoundMessage,
} from "./wallet-auth";

export type CampaignMetaDto = {
  chainId: number;
  address: string;
  name: string;
  description: string;
  marketKey: string | null;
  createTxHash: string | null;
  createLogIndex: number | null;
  /** Populated from idx_campaign_created when the create-event FK is linked. */
  creator: string | null;
  id20: string | null;
  gauge: string | null;
  maxRecipients: number | null;
  createBlockNumber: number | null;
  createdTxHash: string | null;
  linked: boolean;
  /** Display-cache funds (uint decimal strings); null until snapshotted. */
  totalPrincipal: string | null;
  allocatedYield: string | null;
  unallocatedYield: string | null;
  accruedYield: string | null;
  registry: string | null;
  id20Symbol: string | null;
  id20Decimals: number | null;
  fundsUpdatedAt: string | null;
  migratedTo: string | null;
  migratedFrom: string | null;
  migrationNotice: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ContributionProofDto = {
  id: string;
  chainId: number;
  campaign: string;
  contributor: string;
  epoch: number;
  title: string;
  summary: string;
  proofUrl: string | null;
  proofText: string | null;
  createdAt: string;
  updatedAt: string;
};

async function signAndPutMeta(input: {
  walletClient: WalletClient;
  account: Address;
  chainId: number;
  campaign: Address;
  name: string;
  description: string;
  marketKey?: string | null;
  migratedTo?: string | null;
  migratedFrom?: string | null;
  migrationNotice?: string | null;
}) {
  const at = await getBlockchainISOString();
  const migration =
    input.migratedTo !== undefined ||
    input.migratedFrom !== undefined ||
    input.migrationNotice !== undefined
      ? {
          migratedTo: input.migratedTo ?? null,
          migratedFrom: input.migratedFrom ?? null,
          migrationNotice: input.migrationNotice ?? null,
        }
      : null;
  const message = buildCampaignMetaMessage({
    chainId: input.chainId,
    campaign: input.campaign,
    name: input.name,
    description: input.description,
    at,
    ...(migration ?? {}),
  });
  const signature = (await input.walletClient.signMessage({
    account: input.account,
    message,
  })) as Hex;

  const res = await fetch(`/api/campaigns/${input.campaign}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chainId: input.chainId,
      name: input.name,
      description: input.description,
      marketKey: input.marketKey ?? null,
      ...(migration ?? {}),
      at,
      address: input.account,
      signature,
      message,
    }),
  });
  const data = (await res.json()) as {
    campaign?: CampaignMetaDto;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Failed to save metadata (${res.status})`);
  }
  return data.campaign!;
}

export async function fetchCampaignMeta(
  campaign: string,
  chainId: number,
): Promise<{ configured: boolean; campaign: CampaignMetaDto | null }> {
  const res = await fetch(
    `/api/campaigns/${campaign}?chainId=${chainId}`,
    { cache: "no-store" },
  );
  if (!res.ok) {
    throw new Error(`Failed to load campaign meta (${res.status})`);
  }
  return res.json();
}

/** Batched create-event ∪ meta list from Postgres (no live funds). */
export async function fetchCampaignsList(
  chainId: number,
  opts?: { creator?: string; limit?: number },
): Promise<{ configured: boolean; campaigns: CampaignMetaDto[] }> {
  // Prefer the unfiltered public list (CDN + server TTL) and filter client-side.
  // Signed-in creator queries were much slower in wallet evidence for #22 when
  // they raced many pending /api/index/cursors calls and skipped CDN cache.
  const qs = new URLSearchParams({ chainId: String(chainId) });
  if (opts?.limit != null) qs.set("limit", String(opts.limit));
  // Default browser cache honors the route's Cache-Control (s-maxage=15).
  const res = await fetch(`/api/campaigns?${qs}`);
  if (!res.ok) {
    throw new Error(`Failed to list campaigns (${res.status})`);
  }
  const json = (await res.json()) as {
    configured: boolean;
    campaigns: CampaignMetaDto[];
  };
  if (!opts?.creator) return json;
  const creatorLc = opts.creator.toLowerCase();
  return {
    ...json,
    campaigns: json.campaigns.filter(
      (c) => c.creator?.toLowerCase() === creatorLc,
    ),
  };
}

export async function saveCampaignMeta(input: {
  walletClient: WalletClient;
  account: Address;
  chainId: number;
  campaign: Address;
  name: string;
  description: string;
  marketKey?: string | null;
  migratedTo?: string | null;
  migratedFrom?: string | null;
  migrationNotice?: string | null;
}) {
  return signAndPutMeta(input);
}

export type CampaignFundsSnapshotDto = {
  address: string;
  totalPrincipal: string;
  allocatedYield: string;
  unallocatedYield: string;
  accruedYield?: string | null;
  registry?: string | null;
  id20Symbol?: string | null;
  id20Decimals?: number | null;
};

/** Fire-and-forget friendly write-back of on-chain funds into Postgres. */
export async function postCampaignFundsSnapshot(input: {
  chainId: number;
  campaigns: CampaignFundsSnapshotDto[];
}): Promise<{ ok: boolean; updated: number; skipped: string[] }> {
  if (input.campaigns.length === 0) {
    return { ok: true, updated: 0, skipped: [] };
  }
  const res = await fetch("/api/campaigns/funds-snapshot", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    updated?: number;
    skipped?: string[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Funds snapshot failed (${res.status})`);
  }
  return {
    ok: true,
    updated: data.updated ?? 0,
    skipped: data.skipped ?? [],
  };
}

/** Best-effort snapshot write; never throws into the UI path. */
export function scheduleCampaignFundsSnapshot(input: {
  chainId: number;
  campaigns: CampaignFundsSnapshotDto[];
}): void {
  if (typeof window === "undefined" || input.campaigns.length === 0) return;
  void postCampaignFundsSnapshot(input).catch(() => {});
}

export async function fetchContributionProofs(
  campaign: string,
  chainId: number,
  epoch?: number,
): Promise<{
  configured: boolean;
  epoch: number;
  proofs: ContributionProofDto[];
  matchboxProofGate?: boolean;
}> {
  const qs = new URLSearchParams({ chainId: String(chainId) });
  if (epoch != null) qs.set("epoch", String(epoch));
  const res = await fetch(`/api/campaigns/${campaign}/proofs?${qs}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Failed to load proofs (${res.status})`);
  }
  return res.json();
}

/** Total per-epoch proof submission counts keyed by lowercase campaign address. */
export async function fetchContributionProofCounts(
  chainId: number,
  campaigns: string[],
): Promise<{
  configured: boolean;
  counts: Record<string, number>;
}> {
  if (campaigns.length === 0) {
    return { configured: true, counts: {} };
  }
  const qs = new URLSearchParams({
    chainId: String(chainId),
    campaigns: campaigns.join(","),
  });
  const res = await fetch(`/api/campaigns/proof-counts?${qs}`, {
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Failed to load proof counts (${res.status})`);
  }
  return res.json();
}

export async function submitContributionProof(input: {
  walletClient: WalletClient;
  account: Address;
  chainId: number;
  campaign: Address;
  epoch: number;
  title: string;
  summary: string;
  proofUrl?: string;
  proofText?: string;
}) {
  const at = await getBlockchainISOString();
  const proofUrl = input.proofUrl?.trim() ?? "";
  const proofText = input.proofText?.trim() ?? "";
  const message = buildContributionProofMessage({
    chainId: input.chainId,
    campaign: input.campaign,
    epoch: input.epoch,
    title: input.title,
    summary: input.summary,
    proofUrl,
    proofText,
    at,
  });
  const signature = (await input.walletClient.signMessage({
    account: input.account,
    message,
  })) as Hex;

  const res = await fetch(`/api/campaigns/${input.campaign}/proofs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chainId: input.chainId,
      epoch: input.epoch,
      title: input.title,
      summary: input.summary,
      proofUrl: proofUrl || null,
      proofText: proofText || null,
      at,
      address: input.account,
      signature,
      message,
    }),
  });
  const data = (await res.json()) as {
    proof?: ContributionProofDto;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Failed to submit proof (${res.status})`);
  }
  return data.proof!;
}

export type MerkleProofDto = {
  roundId: string;
  root: string;
  total: string;
  index: number;
  account: string;
  amount: string;
  proof: Hex[];
  campaign?: string;
};

export async function persistMerkleRound(input: {
  walletClient: WalletClient;
  account: Address;
  chainId: number;
  campaign: Address;
  roundId: string;
  epoch?: number | null;
  root: Hex;
  total: string;
  txHash?: Hex | null;
  treeDump?: unknown;
  leaves: Array<{
    index: number;
    account: Address;
    amount: string;
    proof: Hex[];
  }>;
}): Promise<void> {
  const at = await getBlockchainISOString();
  const message = buildMerkleRoundMessage({
    chainId: input.chainId,
    campaign: input.campaign,
    roundId: input.roundId,
    root: input.root,
    total: input.total,
    at,
  });
  const signature = (await input.walletClient.signMessage({
    account: input.account,
    message,
  })) as Hex;

  const res = await fetch(`/api/campaigns/${input.campaign}/merkle-rounds`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chainId: input.chainId,
      roundId: input.roundId,
      epoch: input.epoch ?? null,
      root: input.root,
      total: input.total,
      txHash: input.txHash ?? null,
      treeDump: input.treeDump ?? null,
      leaves: input.leaves,
      at,
      address: input.account,
      signature,
      message,
    }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to persist Merkle round (${res.status})`);
  }
}

export async function fetchMerkleProofs(input: {
  campaign: string;
  chainId: number;
  account: Address;
  roundId?: string;
}): Promise<{
  configured: boolean;
  proof: MerkleProofDto | null;
  proofs: MerkleProofDto[];
}> {
  const qs = new URLSearchParams({
    chainId: String(input.chainId),
    account: input.account,
  });
  if (input.roundId != null) qs.set("roundId", input.roundId);
  const res = await fetch(
    `/api/campaigns/${input.campaign}/merkle-proof?${qs}`,
    { cache: "no-store" },
  );
  if (!res.ok) {
    throw new Error(`Failed to load Merkle proof (${res.status})`);
  }
  return res.json();
}

export async function fetchMerkleLeavesForAccount(input: {
  chainId: number;
  account: Address;
  campaign?: Address;
}): Promise<{ configured: boolean; leaves: MerkleProofDto[] }> {
  const qs = new URLSearchParams({
    chainId: String(input.chainId),
    account: input.account,
  });
  if (input.campaign) qs.set("campaign", input.campaign);
  const res = await fetch(`/api/merkle-leaves?${qs}`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Failed to load Merkle leaves (${res.status})`);
  }
  return res.json();
}
