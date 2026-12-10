"use client";

import { useMemo, useState } from "react";
import { getAddress, isAddress } from "viem";
import { useAccount } from "wagmi";
import { Panel } from "@/components/app/ui/Panel";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import { UsdAmount } from "@/components/app/ui/UsdAmount";
import { campaignAbi, type CampaignDetail } from "@/lib/campaigns";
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
  const { openDrawer } = useUserDrawer();
  const [recipient, setRecipient] = useState("");

  const claimTo =
    recipient.trim() && isAddress(recipient.trim())
      ? getAddress(recipient.trim())
      : address ?? null;

  const claimSteps = useMemo((): TxStep[] => {
    if (!claimTo) return [];
    return [
      makeAddressWriteStep({
        key: "claim",
        label: "Claim yield",
        displayLabelBtn: true,
        abi: campaignAbi as never,
        address: detail.address,
        variables: {
          functionName: "claim",
          args: [claimTo],
        },
      }),
    ];
  }, [claimTo, detail.address]);

  const canClaimSelf = detail.viewerShareOf > BigInt(0);

  return (
    <Panel title="Contributor / claim">
      <div className="flex flex-col gap-4 px-5 py-4">
        <p className="m-0 text-sm text-mute leading-relaxed">
          Anyone can call claim for a recipient; Id20 always goes to that
          address. Your current share:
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
          <TransactionFlowButton
            steps={claimSteps}
            disabled={!claimTo || (claimTo === address && !canClaimSelf)}
            onComplete={onDone}
          >
            {canClaimSelf ? "Claim your yield" : "Claim for recipient"}
          </TransactionFlowButton>
        )}
      </div>
    </Panel>
  );
}
