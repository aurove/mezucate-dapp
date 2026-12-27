"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAddress, isAddress, type Hex } from "viem";
import { useAccount, useChainId, usePublicClient } from "wagmi";
import { Panel } from "@/components/app/ui/Panel";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import { UsdAmount } from "@/components/app/ui/UsdAmount";
import {
  campaignAbi,
  fetchUnclaimedMerkleLeaves,
  legacyCampaignAbi,
  type CampaignDetail,
} from "@/lib/campaigns";
import {
  TransactionFlowButton,
  makeAddressWriteStep,
  type TxStep,
} from "@/lib/tx-flow";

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

  const merkleQuery = useQuery({
    queryKey: ["merkle-proofs", chainId, detail.address, claimTo ?? "none"],
    enabled: Boolean(claimTo && chainId && publicClient),
    queryFn: async () => {
      if (!claimTo || !publicClient) return [];
      return fetchUnclaimedMerkleLeaves(
        publicClient,
        chainId,
        claimTo,
        detail.address,
      );
    },
    staleTime: 5_000,
  });

  const merkleLeaves = merkleQuery.data ?? [];
  const merkleTotal = merkleLeaves.reduce(
    (sum, leaf) => sum + BigInt(leaf.amount),
    BigInt(0),
  );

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
    if (!claimTo || merkleLeaves.length === 0) return [];
    return merkleLeaves.map((leaf) =>
      makeAddressWriteStep({
        key: `claim-merkle-${leaf.roundId}-${leaf.index}`,
        label: `Claim Merkle round ${leaf.roundId}`,
        displayLabelBtn: true,
        abi: campaignAbi as never,
        address: detail.address,
        variables: {
          functionName: "claimMerkle",
          args: [
            BigInt(leaf.roundId),
            BigInt(leaf.index),
            getAddress(leaf.account),
            BigInt(leaf.amount),
            leaf.proof as Hex[],
          ],
        },
      }),
    );
  }, [claimTo, detail.address, merkleLeaves]);

  const canClaimSelf = detail.viewerShareOf > BigInt(0);

  return (
    <Panel title="Creator claim">
      <div className="flex flex-col gap-4 px-5 py-4">
        <p className="m-0 text-sm text-mute leading-relaxed">
          Claim Id20 rewards for verified content. Anyone can submit the claim;
          tokens always go to the recipient. Cash out to MUSD from Cash out.
          Ballot shares and Merkle round leaves are separate.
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
            <TransactionFlowButton
              steps={shareSteps}
              disabled={!claimTo || (claimTo === address && !canClaimSelf)}
              onComplete={onDone}
            >
              {canClaimSelf ? "Claim ballot share" : "Claim ballot for recipient"}
            </TransactionFlowButton>

            {merkleQuery.isLoading ? (
              <p className="m-0 text-xs text-mute">Checking Merkle leaves…</p>
            ) : merkleLeaves.length > 0 ? (
              <>
                <p className="m-0 text-xs text-mute">
                  {merkleLeaves.length} unclaimed Merkle leaf
                  {merkleLeaves.length === 1 ? "" : "s"}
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
                  Claim Merkle reward
                  {merkleLeaves.length === 1 ? "" : "s"}
                </TransactionFlowButton>
              </>
            ) : merkleQuery.data ? (
              <p className="m-0 text-xs text-mute">
                No unclaimed Merkle leaf for this address on this campaign.
              </p>
            ) : null}
          </div>
        )}
      </div>
    </Panel>
  );
}
