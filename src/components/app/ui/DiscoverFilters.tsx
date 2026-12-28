"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import {
  ContractsUnavailable,
  contractsDeployedOn,
} from "@/components/app/ui/ContractsUnavailable";
import { EmptyState } from "@/components/app/ui/EmptyState";
import {
  campaignDisplayName,
  campaignStatusFromFunds,
  enrichCampaignFunds,
  fetchCampaignSummaries,
  formatRpcError,
  type CampaignSummary,
} from "@/lib/campaigns";
import type { DiscoverSeedCampaign } from "@/lib/campaigns/discover-types";
import { formatUsd, sumAmountUsd, useSpotPrices } from "@/lib/prices";
import { DISCOVER_FILTERS } from "@/lib/app/mock-data";
import { getAppChain } from "@/lib/web3/chains";
import { CampaignCard } from "./CampaignCard";

function seedToSummary(seed: DiscoverSeedCampaign): CampaignSummary {
  const toBig = (v: string) => {
    try {
      return BigInt(v || "0");
    } catch {
      return BigInt(0);
    }
  };
  return {
    address: seed.address as CampaignSummary["address"],
    creator: seed.creator as CampaignSummary["creator"],
    id20: seed.id20 as CampaignSummary["id20"],
    gauge: seed.gauge as CampaignSummary["gauge"],
    maxRecipients: seed.maxRecipients,
    blockNumber: BigInt(seed.createBlockNumber),
    transactionHash: (seed.createdTxHash as `0x${string}` | null) ?? null,
    totalPrincipal: toBig(seed.totalPrincipal),
    allocatedYield: toBig(seed.allocatedYield),
    unallocatedYield: toBig(seed.unallocatedYield),
    marketLabel: seed.marketLabel,
    marketKey: seed.marketKey,
    meta: seed.name
      ? {
          name: seed.name,
          description: seed.description,
          market: seed.marketKey ?? "",
          createdAt: seed.createdAt ? Date.parse(seed.createdAt) : 0,
          txHash: seed.createdTxHash,
        }
      : seed.description
        ? {
            name: "",
            description: seed.description,
            market: seed.marketKey ?? "",
            createdAt: seed.createdAt ? Date.parse(seed.createdAt) : 0,
            txHash: seed.createdTxHash,
          }
        : null,
  };
}

function filterCampaigns(
  campaigns: CampaignSummary[],
  query: string,
  chip: string,
  /** Until on-chain funds land, Live/New would hide every SSR card. */
  fundsReady: boolean,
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

    if (!fundsReady && (chip === "Live" || chip === "New" || chip === "High pool")) {
      return true;
    }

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

export function DiscoverFilters({
  initialSeed = [],
}: {
  initialSeed?: DiscoverSeedCampaign[];
}) {
  const [query, setQuery] = useState("");
  const [chip, setChip] = useState<string>("High pool");
  const appChain = getAppChain();
  const chainId = appChain.id;
  const contractsReady = contractsDeployedOn(chainId);
  const publicClient = usePublicClient({ chainId });
  const queryClient = useQueryClient();
  const pricesQuery = useSpotPrices();

  const seededSummaries = useMemo(
    () => initialSeed.map(seedToSummary),
    [initialSeed],
  );

  const listQuery = useQuery({
    queryKey: ["campaigns-discover", chainId],
    enabled: Boolean(publicClient && contractsReady),
    queryFn: async () => {
      if (!publicClient) return [];
      // Paint from Postgres immediately; funds enrich below.
      return fetchCampaignSummaries(publicClient, chainId, { funds: false });
    },
    initialData: seededSummaries.length > 0 ? seededSummaries : undefined,
    staleTime: 15_000,
  });

  // Key on addresses only so setQueryData(funds) does not re-trigger enrich.
  const listAddressKey = useMemo(
    () =>
      (listQuery.data ?? [])
        .map((c) => c.address.toLowerCase())
        .sort()
        .join(","),
    [listQuery.data],
  );

  const fundsQuery = useQuery({
    queryKey: ["campaigns-discover-funds", chainId, listAddressKey],
    enabled: Boolean(publicClient && listQuery.isSuccess && listAddressKey),
    queryFn: async () => {
      if (!publicClient) return false;
      const current =
        queryClient.getQueryData<CampaignSummary[]>([
          "campaigns-discover",
          chainId,
        ]) ?? [];
      if (current.length === 0) return false;
      const enriched = await enrichCampaignFunds(publicClient, current);
      queryClient.setQueryData(["campaigns-discover", chainId], enriched);
      return true;
    },
    staleTime: 15_000,
  });

  useEffect(() => {
    if (fundsQuery.isError && process.env.NODE_ENV !== "production") {
      console.warn("[discover] fund enrich failed", fundsQuery.error);
    }
  }, [fundsQuery.isError, fundsQuery.error]);

  // Apply Live/New as soon as we have any DB funds snapshot; otherwise wait
  // for on-chain enrich so zero placeholders do not blank Live campaigns.
  const hasDbFundsSnapshot =
    initialSeed.some((s) => s.fundsReady) ||
    (listQuery.data ?? []).some(
      (c) =>
        c.totalPrincipal > BigInt(0) ||
        c.allocatedYield > BigInt(0) ||
        c.unallocatedYield > BigInt(0),
    );
  const fundsReady =
    fundsQuery.isSuccess || fundsQuery.isError || hasDbFundsSnapshot;
  const results = useMemo(
    () =>
      filterCampaigns(listQuery.data ?? [], query, chip, fundsReady),
    [listQuery.data, query, chip, fundsReady],
  );

  const poolsUsd = sumAmountUsd(
    (listQuery.data ?? []).map((c) => ({
      amount: c.totalPrincipal,
      marketKey: c.marketKey,
    })),
    pricesQuery.data,
  );

  const loadingLabel = listQuery.isLoading
    ? "Loading campaigns…"
    : fundsQuery.isFetching
      ? "Updating balances…"
      : null;

  if (!contractsReady) {
    return <ContractsUnavailable chainId={chainId} />;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2 items-center">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search briefs, address, or brand"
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

      {listQuery.isLoading && seededSummaries.length === 0 ? (
        <section
          className="grid grid-cols-1 md:grid-cols-2 gap-4 min-h-[28rem]"
          aria-busy
        >
          <p className="m-0 text-sm text-mute md:col-span-2">{loadingLabel}</p>
          {[0, 1].map((i) => (
            <div
              key={i}
              className="min-h-[14rem] rounded-2xl border border-dashed border-forest/15 bg-white/60"
            />
          ))}
        </section>
      ) : listQuery.isError ? (
        <EmptyState
          eyebrow="Explore"
          title="Could not load campaigns"
          body={
            listQuery.error
              ? formatRpcError(listQuery.error)
              : "Campaign list failed."
          }
        />
      ) : results.length === 0 ? (
        <EmptyState
          eyebrow="Explore"
          title="No briefs match"
          body="Try another filter, or launch a UGC campaign to get started."
          actionHref="/app/campaigns/new"
          actionLabel="Launch a campaign"
        />
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4 min-h-[28rem]">
          {results.map((campaign) => (
            <CampaignCard key={campaign.address} campaign={campaign} />
          ))}
        </section>
      )}

      {listQuery.data && listQuery.data.length > 0 ? (
        <p className="m-0 font-mono text-[11px] text-mute">
          Showing {results.length} of {listQuery.data.length} ·{" "}
          {formatUsd(poolsUsd)} sponsored principal
          {fundsQuery.isFetching ? " · updating balances…" : ""}
        </p>
      ) : null}
    </div>
  );
}
