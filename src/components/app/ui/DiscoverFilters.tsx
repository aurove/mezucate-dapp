"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import { EmptyState } from "@/components/app/ui/EmptyState";
import {
  campaignDisplayName,
  campaignStatusFromFunds,
  fetchCampaignSummaries,
  formatRpcError,
  type CampaignSummary,
} from "@/lib/campaigns";
import { formatUsd, sumAmountUsd, useSpotPrices } from "@/lib/prices";
import { DISCOVER_FILTERS } from "@/lib/app/mock-data";
import { getAppChain } from "@/lib/web3/chains";
import { CampaignCard } from "./CampaignCard";

function filterCampaigns(
  campaigns: CampaignSummary[],
  query: string,
  chip: string,
): CampaignSummary[] {
  const q = query.trim().toLowerCase();
  return campaigns.filter((c) => {
    const title = campaignDisplayName({
      address: c.address,
      metaName: c.meta?.name,
    }).toLowerCase();
    const body = (
      c.meta?.description ??
      c.marketLabel ??
      ""
    ).toLowerCase();
    const matchesQuery =
      !q ||
      title.includes(q) ||
      body.includes(q) ||
      c.address.toLowerCase().includes(q) ||
      c.creator.toLowerCase().includes(q);
    if (!matchesQuery) return false;

    const status = campaignStatusFromFunds(c.totalPrincipal);
    if (chip === "All") return true;
    if (chip === "Live") return status === "Live";
    if (chip === "New") return status === "New";
    if (chip === "High pool") {
      return c.unallocatedYield + c.totalPrincipal > BigInt(0);
    }
    return true;
  });
}

export function DiscoverFilters() {
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState<string>(DISCOVER_FILTERS[0]);
  const appChain = getAppChain();
  const chainId = appChain.id;
  const publicClient = usePublicClient({ chainId });
  const pricesQuery = useSpotPrices();

  const listQuery = useQuery({
    queryKey: ["campaigns-discover", chainId],
    enabled: Boolean(publicClient),
    queryFn: async () => {
      if (!publicClient) return [];
      return fetchCampaignSummaries(publicClient, chainId);
    },
    staleTime: 15_000,
  });

  const results = useMemo(
    () => filterCampaigns(listQuery.data ?? [], query, chip),
    [listQuery.data, query, chip],
  );

  const poolsUsd = sumAmountUsd(
    (listQuery.data ?? []).map((c) => ({
      amount: c.totalPrincipal,
      marketKey: c.marketKey,
    })),
    pricesQuery.data,
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2 items-center">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, address, or creator"
          className="flex-1 min-w-[180px] min-h-11 px-4 rounded-full border border-forest/12 bg-white text-sm text-forest placeholder:text-mute outline-none focus:border-forest/30"
        />
        {DISCOVER_FILTERS.map((label) => {
          const on = chip === label;
          return (
            <button
              key={label}
              type="button"
              data-on={on ? "true" : "false"}
              onClick={() => setChip(label)}
              className={[
                "inline-flex items-center min-h-[34px] px-3.5 rounded-full border text-xs font-semibold transition-colors",
                on
                  ? "bg-forest text-cream border-transparent"
                  : "bg-white text-mute border-forest/12 hover:border-forest/25 hover:text-forest",
              ].join(" ")}
            >
              {label}
            </button>
          );
        })}
      </div>

      {listQuery.isLoading ? (
        <p className="m-0 text-sm text-mute">Loading campaigns from chain…</p>
      ) : listQuery.isError ? (
        <EmptyState
          eyebrow="Discover"
          title="Could not load campaigns"
          body={
            listQuery.error
              ? formatRpcError(listQuery.error)
              : "RPC getLogs failed."
          }
        />
      ) : results.length === 0 ? (
        <EmptyState
          eyebrow="Discover"
          title="No campaigns match"
          body="Try another filter, or deploy a campaign to get started."
          actionHref="/app/campaigns/new"
          actionLabel="New campaign"
        />
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {results.map((campaign) => (
            <CampaignCard key={campaign.address} campaign={campaign} />
          ))}
        </section>
      )}

      {listQuery.data && listQuery.data.length > 0 ? (
        <p className="m-0 font-mono text-[11px] text-mute">
          Showing {results.length} of {listQuery.data.length} · pools{" "}
          {formatUsd(poolsUsd)} principal
        </p>
      ) : null}
    </div>
  );
}
