"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatUnits, type Address } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { CampaignSideDrawer } from "@/components/app/campaigns/CampaignSideDrawer";
import { AppStat } from "@/components/app/ui/AppStat";
import { campaignAbi, legacyCampaignAbi } from "@/lib/campaigns/abi";
import { formatId20Amount } from "@/lib/campaigns/format";
import {
  TransactionFlowButton,
  makeAddressWriteStep,
  type TxStep,
} from "@/lib/tx-flow";
import { getAppChain } from "@/lib/web3/chains";
import { shortAddress } from "@/lib/web3/format";

type AllocationPreview = {
  configured: boolean;
  recipients: Address[];
  amounts: string[];
  totalReferralActivity: string;
  rewardPool: string;
  referrers?: Array<{
    referrer: Address;
    activity: string;
    referralCount: number;
  }>;
  error?: string;
};

type GrowthCreatorPanelProps = {
  campaignAddress: Address;
  creatorWallet: Address;
};

/**
 * Creator-only Growth tools: side drawers to pull gauge rewards and to
 * allocate the proportional referral ballot already computed by the API.
 */
export function GrowthCreatorPanel({
  campaignAddress,
  creatorWallet,
}: GrowthCreatorPanelProps) {
  const chain = getAppChain();
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: chain.id });
  const queryClient = useQueryClient();
  const [drawer, setDrawer] = useState<"gauge" | "allocate" | null>(null);

  const isCreator =
    Boolean(address) &&
    address!.toLowerCase() === creatorWallet.toLowerCase();

  const fundsQuery = useQuery({
    queryKey: ["growth-creator-funds", chain.id, campaignAddress],
    enabled: Boolean(publicClient && isCreator),
    refetchInterval: drawer ? 8_000 : false,
    queryFn: async () => {
      if (!publicClient) {
        return {
          unallocated: BigInt(0),
          accrued: BigInt(0),
          maxRecipients: 8,
        };
      }
      const [unallocated, accrued, maxRecipients] = await Promise.all([
        publicClient.readContract({
          address: campaignAddress,
          abi: campaignAbi,
          functionName: "unallocatedYield",
        }),
        publicClient.readContract({
          address: campaignAddress,
          abi: campaignAbi,
          functionName: "accruedYield",
        }),
        publicClient.readContract({
          address: campaignAddress,
          abi: legacyCampaignAbi,
          functionName: "maxRecipients",
        }),
      ]);
      return {
        unallocated: unallocated as bigint,
        accrued: accrued as bigint,
        maxRecipients: Number(maxRecipients),
      };
    },
  });

  const unallocated = fundsQuery.data?.unallocated ?? BigInt(0);
  const maxRecipients = fundsQuery.data?.maxRecipients ?? 8;

  const previewQuery = useQuery({
    queryKey: [
      "growth-allocation-preview",
      chain.id,
      address,
      unallocated.toString(),
      maxRecipients,
    ],
    enabled: Boolean(isCreator && address && drawer === "allocate"),
    queryFn: async (): Promise<AllocationPreview> => {
      const qs = new URLSearchParams({
        chainId: String(chain.id),
        creator: address!,
        rewardPool: unallocated.toString(),
        maxRecipients: String(maxRecipients),
      });
      const res = await fetch(`/api/growth/allocation-preview?${qs}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as AllocationPreview;
      if (!res.ok) throw new Error(json.error || "Failed to preview allocation");
      return json;
    },
  });

  const gaugeSteps: TxStep[] = useMemo(
    () => [
      makeAddressWriteStep({
        key: "growth-claim-gauge",
        label: "Pull gauge rewards",
        displayLabelBtn: true,
        abi: campaignAbi as never,
        address: campaignAddress,
        variables: { functionName: "claimGaugeRewards", args: [] },
      }),
    ],
    [campaignAddress],
  );

  const allocateSteps: TxStep[] = useMemo(() => {
    const recipients = previewQuery.data?.recipients ?? [];
    const amounts = previewQuery.data?.amounts ?? [];
    if (recipients.length === 0 || amounts.length !== recipients.length) {
      return [];
    }
    return [
      makeAddressWriteStep({
        key: "growth-allocate",
        label: "Allocate referral rewards",
        displayLabelBtn: true,
        abi: legacyCampaignAbi as never,
        address: campaignAddress,
        variables: {
          functionName: "allocateRewards",
          args: [recipients, amounts.map((a) => BigInt(a))],
        },
      }),
    ];
  }, [campaignAddress, previewQuery.data?.amounts, previewQuery.data?.recipients]);

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: ["growth-creator-funds"],
    });
    await queryClient.invalidateQueries({
      queryKey: ["growth-allocation-preview"],
    });
    await queryClient.invalidateQueries({ queryKey: ["growth-dashboard"] });
    await queryClient.invalidateQueries({ queryKey: ["growth-unallocated"] });
  };

  if (!isCreator) return null;

  return (
    <>
      <section className="rounded-2xl border border-forest/10 bg-white p-5 sm:p-6">
        <h2 className="m-0 mb-1 text-lg font-bold text-forest">
          Creator tools
        </h2>
        <p className="m-0 mb-4 text-sm text-mute leading-relaxed">
          You own this Growth Campaign. Pull gauge avMEZOm into the vault, then
          allocate the precomputed referral ballot.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <AppStat
            label="Unallocated yield"
            value={formatId20Amount(unallocated, 18)}
            meta="Ready to allocate"
          />
          <AppStat
            label="Accrued yield"
            value={formatId20Amount(fundsQuery.data?.accrued ?? BigInt(0), 18)}
            meta="Includes unallocated"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setDrawer("gauge")}
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold"
          >
            Claim gauge rewards
          </button>
          <button
            type="button"
            onClick={() => setDrawer("allocate")}
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 text-forest text-[13px] font-semibold"
          >
            Allocate referral rewards
          </button>
        </div>
      </section>

      <CampaignSideDrawer
        open={drawer === "gauge"}
        title="Claim gauge rewards"
        eyebrow="Growth · Creator"
        onClose={() => setDrawer(null)}
      >
        <div className="flex flex-col gap-4 px-5 py-4">
          <p className="m-0 text-sm text-mute leading-relaxed">
            Permissionless pull of Id20 gauge rewards into this Growth Campaign
            vault. Unsolicited surplus becomes allocatable yield.
          </p>
          <p className="m-0 font-mono text-xs text-mute">
            Campaign {shortAddress(campaignAddress)}
          </p>
          <TransactionFlowButton
            steps={gaugeSteps}
            disabled={!address}
            onComplete={() => {
              void refresh();
            }}
          >
            Pull gauge rewards
          </TransactionFlowButton>
        </div>
      </CampaignSideDrawer>

      <CampaignSideDrawer
        open={drawer === "allocate"}
        title="Allocate referral rewards"
        eyebrow="Growth · Creator"
        onClose={() => setDrawer(null)}
      >
        <div className="flex flex-col gap-4 px-5 py-4">
          <p className="m-0 text-sm text-mute leading-relaxed">
            Recipients and amounts are preselected from this epoch’s referral
            activity (proportional share). Index 0 receives leftover dust.
            maxRecipients {maxRecipients}.
          </p>

          <div className="rounded-xl border border-forest/10 bg-cream px-3.5 py-3">
            <p className="mono-label text-tan m-0 mb-1">Reward pool</p>
            <p className="m-0 text-lg font-bold text-forest">
              {formatId20Amount(unallocated, 18)} avMEZOm
            </p>
          </div>

          {previewQuery.isLoading ? (
            <p className="m-0 text-sm text-mute">Building ballot…</p>
          ) : previewQuery.isError ? (
            <p className="m-0 text-sm text-red-700 break-words">
              {previewQuery.error instanceof Error
                ? previewQuery.error.message
                : "Preview failed"}
            </p>
          ) : (previewQuery.data?.recipients.length ?? 0) === 0 ? (
            <p className="m-0 text-sm text-mute">
              No referral activity this epoch yet, or unallocated yield is zero.
              Pull gauge rewards first if the vault needs surplus.
            </p>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col gap-2">
              {previewQuery.data!.recipients.map((recipient, i) => (
                <li
                  key={recipient}
                  className="flex items-center justify-between gap-3 rounded-xl border border-forest/10 bg-white px-3.5 py-2.5 text-sm"
                >
                  <span className="font-mono text-xs text-forest">
                    {i}. {shortAddress(recipient)}
                  </span>
                  <span className="font-semibold text-forest">
                    {formatUnits(
                      BigInt(previewQuery.data!.amounts[i] ?? "0"),
                      18,
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <TransactionFlowButton
            steps={allocateSteps}
            disabled={
              !address ||
              unallocated <= BigInt(0) ||
              allocateSteps.length === 0
            }
            onComplete={() => {
              void refresh();
              setDrawer(null);
            }}
          >
            Allocate on-chain
          </TransactionFlowButton>
        </div>
      </CampaignSideDrawer>
    </>
  );
}
