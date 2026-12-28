"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAddress, isAddress, type Hex } from "viem";
import { useAccount, useChainId, usePublicClient } from "wagmi";
import { Panel } from "@/components/app/ui/Panel";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import { UsdAmount } from "@/components/app/ui/UsdAmount";
import {
  CLAIM_MULTICALL_BATCH_SIZE,
  campaignAbi,
  campaignSupportsMerkle,
  chunkClaimCampaigns,
  encodeCampaignSettleMerkleCall,
  fetchCampaignClaimable,
  fetchUnclaimedMerkleLeaves,
  legacyCampaignAbi,
  multicall3Abi,
  type CampaignDetail,
} from "@/lib/campaigns";
import {
  TransactionFlowButton,
  makeAddressWriteStep,
  type TxStep,
} from "@/lib/tx-flow";
import { MULTICALL3_ADDRESS } from "@/lib/web3/chains";

function fieldClass() {
  return "w-full min-h-11 px-4 rounded-xl border border-forest/12 bg-cream text-sm text-forest outline-none focus:border-forest/30";
}

export function ClaimPanel({
  detail,
  onDone,
}: {
  detail: CampaignDetail;
  onDone: () => void;
}) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient({ chainId });
  const { openDrawer } = useUserDrawer();
  const [recipient, setRecipient] = useState("");

  const claimTo =
    recipient.trim() && isAddress(recipient.trim())
      ? getAddress(recipient.trim())
      : address ?? null;

  const merkleCapableQuery = useQuery({
    queryKey: ["campaign-merkle-capable", chainId, detail.address],
    enabled: Boolean(publicClient),
    queryFn: async () => {
      if (!publicClient) return false;
      return campaignSupportsMerkle(publicClient, detail.address);
    },
    staleTime: 60_000,
  });
  const merkleCapable = merkleCapableQuery.data === true;

  const merkleQuery = useQuery({
    queryKey: ["merkle-claimable", chainId, detail.address, claimTo ?? "none"],
    enabled: Boolean(merkleCapable && claimTo && chainId && publicClient),
    queryFn: async () => {
      if (!claimTo || !publicClient) {
        return { claimable: BigInt(0), leaves: [] };
      }
      const [claimable, leaves] = await Promise.all([
        fetchCampaignClaimable(publicClient, detail.address, claimTo),
        fetchUnclaimedMerkleLeaves(
          publicClient,
          chainId,
          claimTo,
          detail.address,
        ),
      ]);
      return { claimable, leaves };
    },
    staleTime: 5_000,
  });

  const merkleLeaves = merkleQuery.data?.leaves ?? [];
  const settledClaimable = merkleQuery.data?.claimable ?? BigInt(0);
  const unsettledTotal = merkleLeaves.reduce(
    (sum, leaf) => sum + BigInt(leaf.amount),
    BigInt(0),
  );
  const merkleTotal = settledClaimable + unsettledTotal;

  const shareSteps = useMemo((): TxStep[] => {
    if (!claimTo) return [];
    return [
      makeAddressWriteStep({
        key: "claim",
        label: "Claim ballot share",
        displayLabelBtn: true,
        abi: legacyCampaignAbi as never,
        address: detail.address,
        variables: {
          functionName: "claim",
          args: [claimTo],
        },
      }),
    ];
  }, [claimTo, detail.address]);

  const merkleSteps = useMemo((): TxStep[] => {
    if (!claimTo || merkleTotal === BigInt(0)) return [];
    const settleCalls = merkleLeaves.map((leaf) =>
      encodeCampaignSettleMerkleCall({
        campaign: detail.address,
        roundId: BigInt(leaf.roundId),
        index: BigInt(leaf.index),
        account: getAddress(leaf.account),
        amount: BigInt(leaf.amount),
        proof: leaf.proof as Hex[],
      }),
    );
    const settleChunks = chunkClaimCampaigns(
      settleCalls,
      CLAIM_MULTICALL_BATCH_SIZE,
    );
    const settleSteps = settleChunks.map((chunk, i) =>
      makeAddressWriteStep({
        key: `settle-merkle-batch-${i}`,
        label:
          settleChunks.length > 1
            ? `Settle Merkle batch ${i + 1}/${settleChunks.length}`
            : `Settle ${chunk.length} Merkle leaf${chunk.length === 1 ? "" : "s"}`,
        displayLabelBtn: true,
        abi: multicall3Abi as never,
        address: MULTICALL3_ADDRESS,
        variables: {
          functionName: "aggregate3",
          args: [chunk],
        },
      }),
    );
    return [
      ...settleSteps,
      makeAddressWriteStep({
        key: "claim-rewards",
        label: "Claim accumulated rewards",
        displayLabelBtn: true,
        abi: campaignAbi as never,
        address: detail.address,
        variables: {
          functionName: "claim",
          args: [claimTo],
        },
      }),
    ];
  }, [claimTo, detail.address, merkleLeaves, merkleTotal]);

  const canClaimSelf = detail.viewerShareOf > BigInt(0);

  return (
    <Panel title="Creator claim">
      <div className="flex flex-col gap-4 px-5 py-4">
        <p className="m-0 text-sm text-mute leading-relaxed">
          Claim Id20 rewards for verified content. Anyone can submit the claim;
          tokens always go to the recipient. Cash out to MUSD from Cash out.{" "}
          {merkleCapable
            ? "Merkle rounds accumulate into one withdrawable balance."
            : "Ballot shares are claimed separately from cash-out."}
        </p>
        <UsdAmount
          amount={detail.viewerShareOf}
          decimals={detail.id20Decimals}
          marketKey={detail.marketKey}
          symbol={detail.id20Symbol}
          layout="inline"
        />
        <label className="flex flex-col gap-1.5">
          <span className="mono-label text-tan">
            Claim for (defaults to connected wallet)
          </span>
          <input
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            placeholder={address ?? "0x…"}
            className={fieldClass()}
          />
        </label>
        {!isConnected ? (
          <button
            type="button"
            onClick={openDrawer}
            className="self-start inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold"
          >
            Connect wallet
          </button>
        ) : (
          <div className="flex flex-col gap-3">
            {merkleCapableQuery.data === false ? (
              <TransactionFlowButton
                steps={shareSteps}
                disabled={!claimTo || (claimTo === address && !canClaimSelf)}
                onComplete={onDone}
              >
                {canClaimSelf ? "Claim ballot share" : "Claim ballot for recipient"}
              </TransactionFlowButton>
            ) : null}

            {merkleCapable && merkleQuery.isLoading ? (
              <p className="m-0 text-xs text-mute">Checking claimable rewards…</p>
            ) : merkleCapable && merkleTotal > BigInt(0) ? (
              <>
                <p className="m-0 text-xs text-mute">
                  Withdrawable Merkle rewards
                  {merkleLeaves.length > 0
                    ? ` · ${merkleLeaves.length} leaf${
                        merkleLeaves.length === 1 ? "" : "s"
                      } still settling`
                    : ""}
                </p>
                <UsdAmount
                  amount={merkleTotal}
                  decimals={detail.id20Decimals}
                  marketKey={detail.marketKey}
                  symbol={detail.id20Symbol}
                  layout="inline"
                />
                <TransactionFlowButton
                  steps={merkleSteps}
                  disabled={!claimTo}
                  onComplete={onDone}
                >
                  Claim rewards
                </TransactionFlowButton>
              </>
            ) : merkleCapable && merkleQuery.data ? (
              <p className="m-0 text-xs text-mute">
                No withdrawable Merkle rewards for this address on this campaign.
              </p>
            ) : null}
          </div>
        )}
      </div>
    </Panel>
  );
}
