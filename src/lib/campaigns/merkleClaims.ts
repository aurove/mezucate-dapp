import { getAddress, type Address, type Hex, type PublicClient } from "viem";
import { campaignAbi } from "./abi";
import {
  fetchMerkleLeavesForAccount,
  type MerkleProofDto,
} from "@/lib/storage/client";

export type UnclaimedMerkleLeaf = MerkleProofDto & {
  campaign: Address;
  roundId: string;
};

export async function fetchMerkleLeavesForCampaignAccount(
  chainId: number,
  account: Address,
  campaign?: Address,
): Promise<UnclaimedMerkleLeaf[]> {
  const { configured, leaves } = await fetchMerkleLeavesForAccount({
    chainId,
    account,
    campaign,
  });
  if (!configured || leaves.length === 0) return [];

  const scoped = campaign
    ? leaves.filter(
        (leaf) =>
          leaf.campaign &&
          getAddress(leaf.campaign) === getAddress(campaign),
      )
    : leaves;

  return scoped
    .filter((leaf): leaf is MerkleProofDto & { campaign: string } =>
      Boolean(leaf.campaign),
    )
    .map((leaf) => ({
      ...leaf,
      campaign: getAddress(leaf.campaign),
    }));
}

export async function fetchUnclaimedMerkleLeaves(
  publicClient: PublicClient,
  chainId: number,
  account: Address,
  campaign?: Address,
): Promise<UnclaimedMerkleLeaf[]> {
  const scoped = await fetchMerkleLeavesForCampaignAccount(
    chainId,
    account,
    campaign,
  );
  if (scoped.length === 0) return [];

  const checks = await Promise.all(
    scoped.map(async (leaf) => {
      try {
        const claimed = (await publicClient.readContract({
          address: leaf.campaign,
          abi: campaignAbi,
          functionName: "isMerkleClaimed",
          args: [BigInt(leaf.roundId), BigInt(leaf.index)],
        })) as boolean;
        if (claimed) return null;
        const round = (await publicClient.readContract({
          address: leaf.campaign,
          abi: campaignAbi,
          functionName: "merkleRounds",
          args: [BigInt(leaf.roundId)],
        })) as readonly [Hex, bigint, bigint, boolean];
        if (!round[3]) return null;
        return leaf;
      } catch {
        return null;
      }
    }),
  );

  return checks.filter((leaf): leaf is UnclaimedMerkleLeaf => leaf != null);
}

export async function fetchCampaignClaimable(
  publicClient: PublicClient,
  campaign: Address,
  account: Address,
): Promise<bigint> {
  try {
    return (await publicClient.readContract({
      address: campaign,
      abi: campaignAbi,
      functionName: "claimable",
      args: [account],
    })) as bigint;
  } catch {
    return BigInt(0);
  }
}

export async function campaignSupportsMerkle(
  publicClient: PublicClient,
  campaign: Address,
): Promise<boolean> {
  try {
    await publicClient.readContract({
      address: campaign,
      abi: campaignAbi,
      functionName: "merkleRoundCount",
    });
    return true;
  } catch {
    return false;
  }
}
