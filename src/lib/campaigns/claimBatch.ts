import {
  encodeFunctionData,
  type Address,
  type Hex,
} from "viem";
import { campaignAbi, legacyCampaignAbi } from "./abi";

/** Max `claim` calls packed into one Multicall3 transaction. */
export const CLAIM_MULTICALL_BATCH_SIZE = 25;

export const multicall3Abi = [
  {
    type: "function",
    name: "aggregate3",
    stateMutability: "payable",
    inputs: [
      {
        name: "calls",
        type: "tuple[]",
        components: [
          { name: "target", type: "address" },
          { name: "allowFailure", type: "bool" },
          { name: "callData", type: "bytes" },
        ],
      },
    ],
    outputs: [
      {
        name: "returnData",
        type: "tuple[]",
        components: [
          { name: "success", type: "bool" },
          { name: "returnData", type: "bytes" },
        ],
      },
    ],
  },
] as const;

export type Multicall3Call3 = {
  target: Address;
  allowFailure: boolean;
  callData: Hex;
};

export function encodeCampaignClaimCall(
  campaign: Address,
  recipient: Address,
): Multicall3Call3 {
  return {
    target: campaign,
    // allowFailure must stay false: with true, eth_estimateGas can settle on the
    // cheap "inner call failed" path and wallets submit with too little gas
    // (outer Multicall3 succeeds, claim never runs, no YieldClaimed / Transfer).
    allowFailure: false,
    callData: encodeFunctionData({
      abi: legacyCampaignAbi,
      functionName: "claim",
      args: [recipient],
    }),
  };
}

export function encodeCampaignSettleMerkleCall(input: {
  campaign: Address;
  roundId: bigint;
  index: bigint;
  account: Address;
  amount: bigint;
  proof: readonly `0x${string}`[];
}): Multicall3Call3 {
  return {
    target: input.campaign,
    allowFailure: false,
    callData: encodeFunctionData({
      abi: campaignAbi,
      functionName: "settleMerkle",
      args: [
        input.roundId,
        input.index,
        input.account,
        input.amount,
        input.proof,
      ],
    }),
  };
}

export function encodeCampaignClaimRewardsCall(
  campaign: Address,
  account: Address,
): Multicall3Call3 {
  return {
    target: campaign,
    allowFailure: false,
    callData: encodeFunctionData({
      abi: campaignAbi,
      functionName: "claim",
      args: [account],
    }),
  };
}

export function chunkClaimCampaigns<T>(
  items: T[],
  batchSize = CLAIM_MULTICALL_BATCH_SIZE,
): T[][] {
  const size = Math.max(1, batchSize);
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}
