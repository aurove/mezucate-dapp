"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, useChainId, usePublicClient } from "wagmi";
import { AppStat } from "@/components/app/ui/AppStat";
import {
  ContractsUnavailable,
  contractsDeployedOn,
} from "@/components/app/ui/ContractsUnavailable";
import { EmptyState } from "@/components/app/ui/EmptyState";
import { Panel } from "@/components/app/ui/Panel";
import {
  TABLE_PAGE_SIZE,
  TablePager,
  pageCount,
  slicePage,
} from "@/components/app/ui/TablePager";
import { UsdTotal } from "@/components/app/ui/UsdAmount";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import {
  enrichCampaignFunds,
  fetchCampaignsCreatedBy,
  fetchCampaignsSponsoredBy,
  formatRpcError,
  type CampaignSummary,
} from "@/lib/campaigns";
import { sumAmountUsd, useSpotPrices } from "@/lib/prices";
import { fetchContributionProofCounts } from "@/lib/storage/client";
import { getAppChain } from "@/lib/web3/chains";
import { CreatedCampaignRow } from "./CreatedCampaignRow";
import { SponsoredCampaignRow } from "./SponsoredCampaignRow";

export function CampaignsList() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const queryClient = useQueryClient();
  const { openDrawer } = useUserDrawer();
  const appChain = getAppChain();
  const onWrongNetwork = isConnected && chainId !== appChain.id;
  const contractsReady = contractsDeployedOn(appChain.id);
  const pricesQuery = useSpotPrices();
  const [createdPage, setCreatedPage] = useState(0);
  const [sponsoredPage, setSponsoredPage] = useState(0);

  const createdQuery = useQuery({
    queryKey: ["campaigns-created-by", chainId, address],
    enabled: Boolean(address && publicClient && !onWrongNetwork),
    queryFn: async () => {
      if (!address || !publicClient) return [];
      return fetchCampaignsCreatedBy(publicClient, chainId, address, {
        funds: false,
      });
    },
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });

  const createdAddressKey = useMemo(
    () =>
      (createdQuery.data ?? [])
        .map((c) => c.address.toLowerCase())
        .sort()
        .join(","),
    [createdQuery.data],
  );

  const createdFundsQuery = useQuery({
    queryKey: ["campaigns-created-by-funds", chainId, address, createdAddressKey],
    enabled: Boolean(
      address &&
        publicClient &&
        !onWrongNetwork &&
        createdQuery.isSuccess &&
        createdAddressKey,
    ),
    queryFn: async () => {
      if (!address || !publicClient) return false;
      const current =
        queryClient.getQueryData<CampaignSummary[]>([
          "campaigns-created-by",
          chainId,
          address,
        ]) ?? [];
      if (current.length === 0) return false;
      const enriched = await enrichCampaignFunds(publicClient, current);
      queryClient.setQueryData(
        ["campaigns-created-by", chainId, address],
        enriched,
      );
      return true;
    },
    staleTime: 15_000,
  });

  const sponsoredQuery = useQuery({
    queryKey: ["campaigns-sponsored-by", chainId, address],
    enabled: Boolean(address && publicClient && !onWrongNetwork),
    queryFn: async () => {
      if (!address || !publicClient) return [];
      return fetchCampaignsSponsoredBy(publicClient, chainId, address);
    },
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });

  const proofCountsQuery = useQuery({
    queryKey: ["campaign-proof-counts", chainId, createdAddressKey],
    enabled: Boolean(
      address && !onWrongNetwork && createdQuery.isSuccess && createdAddressKey,
    ),
    queryFn: async () => {
      const addresses = (createdQuery.data ?? []).map((c) => c.address);
      return fetchContributionProofCounts(chainId, addresses);
    },
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });

  const campaigns = createdQuery.data ?? [];
  const sponsored = sponsoredQuery.data ?? [];
  const proofCounts =
    proofCountsQuery.data?.configured === true
      ? proofCountsQuery.data.counts
      : null;

  useEffect(() => {
    setCreatedPage((page) =>
      Math.min(page, pageCount(campaigns.length, TABLE_PAGE_SIZE) - 1),
    );
  }, [campaigns.length]);

  useEffect(() => {
    setSponsoredPage((page) =>
      Math.min(page, pageCount(sponsored.length, TABLE_PAGE_SIZE) - 1),
    );
  }, [sponsored.length]);

  const createdPageItems = slicePage(campaigns, createdPage, TABLE_PAGE_SIZE);
  const sponsoredPageItems = slicePage(
    sponsored,
    sponsoredPage,
    TABLE_PAGE_SIZE,
  );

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
  const sponsoredUsd =
    isConnected && !onWrongNetwork
      ? sumAmountUsd(
          sponsored.map((c) => ({
            amount: c.sponsoredPrincipal,
            marketKey: c.marketKey,
          })),
          pricesQuery.data,
        )
      : null;

  return (
    <div className="flex flex-col gap-5">
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <AppStat
          label="Your campaigns"
          value={
            isConnected && !onWrongNetwork ? String(campaigns.length) : "—"
          }
          meta={
            createdQuery.isLoading
              ? "Loading from index…"
              : createdFundsQuery.isFetching
                ? "Updating balances…"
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
          label="Sponsored"
          value={
            isConnected && !onWrongNetwork ? String(sponsored.length) : "—"
          }
          meta={
            sponsoredQuery.isFetching
              ? "Scanning mPOS…"
              : "Campaigns with your positions"
          }
        />
        <AppStat
          label="Your principal"
          value={
            isConnected && !onWrongNetwork ? (
              <UsdTotal
                value={
                  sponsored.length === 0 && pricesQuery.data
                    ? 0
                    : sponsoredUsd
                }
                loading={pricesQuery.isLoading}
              />
            ) : (
              "—"
            )
          }
          meta={
            isConnected && !onWrongNetwork
              ? `USD in ${sponsored.reduce((n, c) => n + c.positionCount, 0)} NFT position${
                  sponsored.reduce((n, c) => n + c.positionCount, 0) === 1
                    ? ""
                    : "s"
                }`
              : "From PositionRegistry NFTs"
          }
        />
      </section>

      {!contractsReady ? (
        <ContractsUnavailable chainId={appChain.id} />
      ) : !isConnected ? (
        <div className="flex flex-col gap-3">
          <EmptyState
            eyebrow="Wallet"
            title="Connect to see your campaigns"
            body="Brand campaigns you launched and yield positions you sponsored load from your connected wallet."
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
            body="Your campaigns are read from the configured yield network."
          />
          <button
            type="button"
            onClick={openDrawer}
            className="self-start inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
          >
            {`Switch to ${appChain.name}`}
          </button>
        </div>
      ) : (
        <>
          {createdQuery.isError ? (
            <EmptyState
              eyebrow="Read failed"
              title="Could not load created campaigns"
              body={
                createdQuery.error
                  ? formatRpcError(createdQuery.error)
                  : "RPC getLogs / multicall failed. Try again in a moment."
              }
              actionHref="/app/campaigns"
              actionLabel="Retry"
            />
          ) : createdQuery.isLoading ? (
            <Panel title="Your campaigns">
              <div className="min-h-[12rem] px-5 py-8" aria-busy>
                <p className="m-0 text-sm text-mute">
                  Scanning CampaignCreated events…
                </p>
                <div className="mt-4 space-y-2">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-12 rounded-xl border border-dashed border-forest/15 bg-cream/80"
                    />
                  ))}
                </div>
              </div>
            </Panel>
          ) : campaigns.length === 0 ? (
            <EmptyState
              eyebrow="Brand"
              title="No campaigns yet"
              body="Launch a UGC brief on an Earn market. You stay the campaign owner and reward verified creators from yield."
              actionHref="/app/campaigns/new"
              actionLabel="Launch a campaign"
            />
          ) : (
            <Panel
              title="Your campaigns"
              href="/app/campaigns/new"
              linkLabel="Launch"
            >
              <div className="hidden sm:grid grid-cols-[1.4fr_0.8fr_0.7fr_0.6fr] gap-4 px-5 py-2.5 mono-label text-tan border-b border-forest/10">
                <span>Campaign</span>
                <span>Status</span>
                <span>Yield / principal</span>
                <span>Proofs</span>
              </div>
              {createdPageItems.map((campaign) => (
                <CreatedCampaignRow
                  key={campaign.address}
                  campaign={campaign}
                  proofCount={
                    proofCounts
                      ? (proofCounts[campaign.address.toLowerCase()] ?? 0)
                      : null
                  }
                />
              ))}
              <TablePager
                page={createdPage}
                total={campaigns.length}
                onPageChange={setCreatedPage}
              />
            </Panel>
          )}

          {sponsoredQuery.isError ? (
            <EmptyState
              eyebrow="Sponsored"
              title="Could not load sponsored positions"
              body={
                sponsoredQuery.error
                  ? formatRpcError(sponsoredQuery.error)
                  : "PositionRegistry scan failed."
              }
            />
          ) : sponsoredQuery.isLoading ? (
            <Panel title="Sponsored campaigns">
              <div className="min-h-[10rem] px-5 py-8" aria-busy>
                <p className="m-0 text-sm text-mute">
                  Scanning PositionMinted for your mPOS NFTs…
                </p>
                <div className="mt-4 space-y-2">
                  {[0, 1].map((i) => (
                    <div
                      key={i}
                      className="h-12 rounded-xl border border-dashed border-forest/15 bg-cream/80"
                    />
                  ))}
                </div>
              </div>
            </Panel>
          ) : sponsored.length === 0 ? (
            <EmptyState
              eyebrow="Sponsor"
              title="No sponsored positions"
              body="Deposit principal into a campaign to back a brand you believe in. Your deposit stays withdrawable; surplus yield funds creator rewards."
              actionHref="/app/discover"
              actionLabel="Explore live briefs"
            />
          ) : (
            <Panel title="Sponsored campaigns">
              <div className="hidden sm:grid grid-cols-[1.4fr_0.7fr_0.9fr_0.5fr] gap-4 px-5 py-2.5 mono-label text-tan border-b border-forest/10">
                <span>Campaign</span>
                <span>Positions</span>
                <span>Your principal</span>
                <span />
              </div>
              {sponsoredPageItems.map((campaign) => (
                <SponsoredCampaignRow
                  key={campaign.address}
                  campaign={campaign}
                />
              ))}
              <TablePager
                page={sponsoredPage}
                total={sponsored.length}
                onPageChange={setSponsoredPage}
              />
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
