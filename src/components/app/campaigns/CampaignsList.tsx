"use client";

import { useQuery } from "@tanstack/react-query";
import { useAccount, useChainId, usePublicClient } from "wagmi";
import { AppStat } from "@/components/app/ui/AppStat";
import { EmptyState } from "@/components/app/ui/EmptyState";
import { Panel } from "@/components/app/ui/Panel";
import { UsdTotal } from "@/components/app/ui/UsdAmount";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import {
  fetchCampaignsCreatedBy,
  formatRpcError,
} from "@/lib/campaigns";
import { sumAmountUsd, useSpotPrices } from "@/lib/prices";
import { getAppChain } from "@/lib/web3/chains";
import { CreatedCampaignRow } from "./CreatedCampaignRow";

export function CampaignsList() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { openDrawer } = useUserDrawer();
  const appChain = getAppChain();
  const onWrongNetwork = isConnected && chainId !== appChain.id;
  const pricesQuery = useSpotPrices();

  const query = useQuery({
    queryKey: ["campaigns-created-by", chainId, address],
    enabled: Boolean(address && publicClient && !onWrongNetwork),
    queryFn: async () => {
      if (!address || !publicClient) return [];
      return fetchCampaignsCreatedBy(publicClient, chainId, address);
    },
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });

  const campaigns = query.data ?? [];
  const unallocUsd =
    isConnected && !onWrongNetwork
      ? sumAmountUsd(
          campaigns.map((c) => ({
            amount: c.unallocatedYield,
            marketKey: c.marketKey,
          })),
          pricesQuery.data,
        )
      : null;
  const principalUsd =
    isConnected && !onWrongNetwork
      ? sumAmountUsd(
          campaigns.map((c) => ({
            amount: c.totalPrincipal,
            marketKey: c.marketKey,
          })),
          pricesQuery.data,
        )
      : null;

  return (
    <div className="flex flex-col gap-5">
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <AppStat
          label="Your campaigns"
          value={
            isConnected && !onWrongNetwork ? String(campaigns.length) : "—"
          }
          meta={
            query.isFetching
              ? "Loading from chain…"
              : onWrongNetwork
                ? `Switch to ${appChain.name}`
                : isConnected
                  ? "Created by this wallet"
                  : "Connect wallet to load"
          }
        />
        <AppStat
          label="Unallocated yield"
          value={
            isConnected && !onWrongNetwork ? (
              <UsdTotal value={unallocUsd} loading={pricesQuery.isLoading} />
            ) : (
              "—"
            )
          }
          meta="USD across your campaigns"
        />
        <AppStat
          label="Total principal"
          value={
            isConnected && !onWrongNetwork ? (
              <UsdTotal value={principalUsd} loading={pricesQuery.isLoading} />
            ) : (
              "—"
            )
          }
          meta="USD · sponsors can withdraw anytime"
        />
      </section>

      {!isConnected ? (
        <div className="flex flex-col gap-3">
          <EmptyState
            eyebrow="Wallet"
            title="Connect to see your campaigns"
            body="Campaigns are listed from CampaignFactory.create events where you are the creator."
          />
          <button
            type="button"
            onClick={openDrawer}
            className="self-start inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
          >
            Connect wallet
          </button>
        </div>
      ) : onWrongNetwork ? (
        <div className="flex flex-col gap-3">
          <EmptyState
            eyebrow="Network"
            title={`Switch to ${appChain.name}`}
            body="Your campaigns are read from the configured Mezo network."
          />
          <button
            type="button"
            onClick={openDrawer}
            className="self-start inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
          >
            {`Switch to ${appChain.name}`}
          </button>
        </div>
      ) : query.isError ? (
        <EmptyState
          eyebrow="Read failed"
          title="Could not load campaigns"
          body={
            query.error
              ? formatRpcError(query.error)
              : "RPC getLogs / multicall failed. Try again in a moment."
          }
          actionHref="/app/campaigns"
          actionLabel="Retry"
        />
      ) : query.isLoading ? (
        <Panel title="Your campaigns">
          <p className="m-0 px-5 py-8 text-sm text-mute">
            Scanning CampaignCreated events…
          </p>
        </Panel>
      ) : campaigns.length === 0 ? (
        <EmptyState
          eyebrow="Creator"
          title="No campaigns yet"
          body="Deploy a Campaign clone for an Id20 Earn market. You stay the creator and can allocate yield later."
          actionHref="/app/campaigns/new"
          actionLabel="New campaign"
        />
      ) : (
        <Panel
          title="Your campaigns"
          href="/app/campaigns/new"
          linkLabel="New →"
        >
          <div className="hidden sm:grid grid-cols-[1.4fr_0.8fr_0.7fr_0.6fr] gap-4 px-5 py-2.5 mono-label text-tan border-b border-forest/10">
            <span>Campaign</span>
            <span>Status</span>
            <span>Yield / principal</span>
            <span>Seats</span>
          </div>
          {campaigns.map((campaign) => (
            <CreatedCampaignRow key={campaign.address} campaign={campaign} />
          ))}
        </Panel>
      )}
    </div>
  );
}
