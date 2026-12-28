import { type AbiEvent, type Address, getAddress, parseAbiItem } from "viem";
import {
  getContractAddress,
  getContractDeploymentBlock,
} from "@/contracts";
import {
  campaignCreatedEvent,
  getLegacyCampaignFactory,
  legacyCampaignCreatedEvent,
  erc20TransferEvent,
  gaugeRewardsClaimedEvent,
  merkleSettledEvent,
  merkleRoundPublishedEvent,
  positionMintedEvent,
  yieldAllocatedEvent,
  yieldClaimedEvent,
} from "@/lib/campaigns/abi";
import type { IndexedEventKey } from "./types";

export type SourceKind = "contract" | "indexed_campaigns" | "id20_avmezom";

export type IndexedEventDefinition = {
  key: IndexedEventKey;
  /** Human-readable event fragment for viem `parseAbiItem`. */
  signature: string;
  abiEvent: AbiEvent;
  sourceKind: SourceKind;
  /** Used when sourceKind === "contract". */
  contractName?: "CampaignFactory" | "PositionRegistry";
  description: string;
};

/**
 * Registry of interested events. Adding a new interest:
 * 1. Wide table + SQL migration + Drizzle schema
 * 2. Entry here
 * 3. Decoder / ingest branch in `ingest.ts`
 * 4. Optional REST filters in events route
 * See docs/event-index.md.
 */
export const INDEXED_EVENTS: readonly IndexedEventDefinition[] = [
  {
    key: "campaign_created",
    // Current Merkle factory omits maxRecipients; legacy ballot factory keeps it.
    signature: campaignCreatedEvent,
    abiEvent: parseAbiItem(campaignCreatedEvent) as AbiEvent,
    sourceKind: "contract",
    contractName: "CampaignFactory",
    description: "CampaignFactory.create / createDeterministic",
  },
  {
    key: "yield_allocated",
    signature: yieldAllocatedEvent,
    abiEvent: parseAbiItem(yieldAllocatedEvent) as AbiEvent,
    sourceKind: "indexed_campaigns",
    description: "Campaign.allocateRewards → YieldAllocated (per clone)",
  },
  {
    key: "yield_claimed",
    signature: yieldClaimedEvent,
    abiEvent: parseAbiItem(yieldClaimedEvent) as AbiEvent,
    sourceKind: "indexed_campaigns",
    description: "Campaign.claim → YieldClaimed (per clone)",
  },
  {
    key: "gauge_rewards_claimed",
    signature: gaugeRewardsClaimedEvent,
    abiEvent: parseAbiItem(gaugeRewardsClaimedEvent) as AbiEvent,
    sourceKind: "indexed_campaigns",
    description: "Campaign.claimGaugeRewards → GaugeRewardsClaimed (per clone)",
  },
  {
    key: "campaign_inbound_transfer",
    signature: erc20TransferEvent,
    abiEvent: parseAbiItem(erc20TransferEvent) as AbiEvent,
    sourceKind: "id20_avmezom",
    description:
      "avMEZOm Id20 Transfer → campaign (donates classified at score time)",
  },
  {
    key: "position_minted",
    signature: positionMintedEvent,
    abiEvent: parseAbiItem(positionMintedEvent) as AbiEvent,
    sourceKind: "contract",
    contractName: "PositionRegistry",
    description: "PositionRegistry mint on Campaign.deposit",
  },
  {
    key: "merkle_round_published",
    signature: merkleRoundPublishedEvent,
    abiEvent: parseAbiItem(merkleRoundPublishedEvent) as AbiEvent,
    sourceKind: "indexed_campaigns",
    description: "Campaign.publishMerkleRound → MerkleRoundPublished",
  },
  {
    key: "merkle_claimed",
    signature: merkleSettledEvent,
    abiEvent: parseAbiItem(merkleSettledEvent) as AbiEvent,
    sourceKind: "indexed_campaigns",
    description: "Campaign.settleMerkle → MerkleSettled",
  },
] as const;

function campaignCreatedDefinition(
  chainId: number | undefined,
  fallback: IndexedEventDefinition,
  sourceAddress?: string,
): IndexedEventDefinition {
  if (chainId == null) return fallback;
  const factory = sourceAddress ?? getContractAddress(chainId, "CampaignFactory");
  const legacy = getLegacyCampaignFactory(chainId);
  const useLegacy = Boolean(
    legacy &&
      factory &&
      factory.toLowerCase() === legacy.address.toLowerCase(),
  );
  const signature = useLegacy
    ? legacyCampaignCreatedEvent
    : campaignCreatedEvent;
  return {
    ...fallback,
    signature,
    abiEvent: parseAbiItem(signature) as AbiEvent,
  };
}

export function getIndexedEvent(
  key: string,
  chainId?: number,
  sourceAddress?: string,
): IndexedEventDefinition | undefined {
  const def = INDEXED_EVENTS.find((e) => e.key === key);
  if (!def) return undefined;
  if (def.key !== "campaign_created") return def;
  return campaignCreatedDefinition(chainId, def, sourceAddress);
}

export function isIndexedEventKey(value: string): value is IndexedEventKey {
  return INDEXED_EVENTS.some((e) => e.key === value);
}

export function resolveContractSource(
  chainId: number,
  def: IndexedEventDefinition,
): { address: Address; fromBlock: number } | null {
  if (def.sourceKind !== "contract" || !def.contractName) return null;
  const address = getContractAddress(chainId, def.contractName);
  const fromBlock = getContractDeploymentBlock(chainId, def.contractName);
  if (!address || fromBlock == null) return null;
  return { address, fromBlock };
}

/** Current factory/registry plus the pre-Merkle Matsnet sources when they differ. */
export function resolveContractSources(
  chainId: number,
  def: IndexedEventDefinition,
): Array<{ address: Address; fromBlock: number }> {
  const current = resolveContractSource(chainId, def);
  const sources = current ? [current] : [];
  const legacy = getLegacyCampaignFactory(chainId);
  if (!legacy || def.sourceKind !== "contract" || !def.contractName) {
    return sources;
  }

  const legacyAddress =
    def.contractName === "CampaignFactory"
      ? getAddress(legacy.address)
      : def.contractName === "PositionRegistry"
        ? getAddress(legacy.registry)
        : null;
  if (!legacyAddress) return sources;
  if (
    sources.some(
      (source) => source.address.toLowerCase() === legacyAddress.toLowerCase(),
    )
  ) {
    return sources;
  }
  sources.push({
    address: legacyAddress,
    fromBlock: legacy.deploymentBlock,
  });
  return sources;
}
