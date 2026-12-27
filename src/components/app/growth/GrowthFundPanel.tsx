"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type Address } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { CampaignSideDrawer } from "@/components/app/campaigns/CampaignSideDrawer";
import { SponsorPanel } from "@/components/app/campaigns/SponsorPanel";
import { AppStat } from "@/components/app/ui/AppStat";
import { fetchCampaignDetail, formatId20Amount } from "@/lib/campaigns";
import { getAppChain } from "@/lib/web3/chains";
import { useUserDrawer } from "../UserDrawerContext";

type GrowthFundPanelProps = {
  campaignAddress: Address;
};

/**
 * Sponsor deposit + donate drawers for the Growth special campaign.
 * Uses the shared SponsorPanel (Id20 / MEZO / MUSD).
 */
export function GrowthFundPanel({ campaignAddress }: GrowthFundPanelProps) {
  const chain = getAppChain();
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient({ chainId: chain.id });
  const queryClient = useQueryClient();
  const { openDrawer } = useUserDrawer();
  const [drawer, setDrawer] = useState<"fund" | null>(null);

  const detailQuery = useQuery({
    queryKey: ["growth-campaign-detail", chain.id, campaignAddress, address],
    enabled: Boolean(publicClient),
    staleTime: 10_000,
    queryFn: async () => {
      if (!publicClient) throw new Error("No public client");
      return fetchCampaignDetail(
        publicClient,
        chain.id,
        campaignAddress,
        address,
      );
    },
  });

  const refresh = async () => {
    await detailQuery.refetch();
    await queryClient.invalidateQueries({ queryKey: ["growth-dashboard"] });
    await queryClient.invalidateQueries({
      queryKey: ["growth-creator-funds"],
    });
  };

  const detail = detailQuery.data;

  return (
    <>
      <section className="rounded-2xl border border-forest/10 bg-white p-5 sm:p-6">
        <h2 className="m-0 mb-1 text-lg font-bold text-forest">
          Fund Growth Campaign
        </h2>
        <p className="m-0 mb-4 text-sm text-mute leading-relaxed">
          Sponsor with withdrawable avMEZOm principal (mPOS), or donate
          avMEZOm as extra yield for referral rewards. Principal stays yours.
        </p>
        {detail ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
            <AppStat
              label="Total principal"
              value={formatId20Amount(detail.totalPrincipal, 18)}
              meta="Sponsored mPOS"
            />
            <AppStat
              label="Unallocated yield"
              value={formatId20Amount(detail.unallocatedYield, 18)}
              meta="Ready to allocate"
            />
            <AppStat
              label="Your Id20"
              value={formatId20Amount(detail.viewerId20Balance, 18)}
              meta={detail.id20Symbol}
            />
          </div>
        ) : detailQuery.isLoading ? (
          <p className="m-0 mb-4 text-sm text-mute">Loading campaign funds…</p>
        ) : detailQuery.isError ? (
          <p className="m-0 mb-4 text-sm text-red-700 break-words">
            {detailQuery.error instanceof Error
              ? detailQuery.error.message
              : "Failed to load campaign"}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {!isConnected ? (
            <button
              type="button"
              onClick={openDrawer}
              className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold"
            >
              Connect wallet
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setDrawer("fund")}
              disabled={!detail}
              className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold disabled:opacity-60"
            >
              Sponsor or donate
            </button>
          )}
        </div>
      </section>

      <CampaignSideDrawer
        open={drawer === "fund"}
        title="Sponsor or donate"
        eyebrow="Growth · Fund"
        onClose={() => setDrawer(null)}
      >
        {detail ? (
          <SponsorPanel
            detail={detail}
            embedded
            onDone={() => {
              void refresh();
            }}
          />
        ) : (
          <p className="m-0 px-5 py-4 text-sm text-mute">Loading…</p>
        )}
      </CampaignSideDrawer>
    </>
  );
}
