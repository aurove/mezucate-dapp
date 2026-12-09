"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  type Address,
  formatUnits,
  getAddress,
  isAddress,
} from "viem";
import { useChainId, usePublicClient } from "wagmi";
import { AppStat } from "@/components/app/ui/AppStat";
import { StatusPill } from "@/components/app/ui/StatusPill";
import {
  campaignDisplayName,
  campaignStatusFromFunds,
  formatId20Amount,
  readCampaignLocalMeta,
} from "@/lib/campaigns";
import { getId20Markets } from "@/lib/markets/id20";
import { getExplorerAddressUrl } from "@/lib/notifications/urls";
import { shortAddress } from "@/lib/web3/format";

const campaignReadAbi = [
  {
    type: "function",
    name: "creator",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "id20",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "maxRecipients",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "totalPrincipal",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "allocatedYield",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "unallocatedYield",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
] as const;

export function CampaignDetailLive({ id }: { id: string }) {
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const address = isAddress(id) ? getAddress(id) : null;

  const query = useQuery({
    queryKey: ["campaign-detail", chainId, address],
    enabled: Boolean(address && publicClient),
    queryFn: async () => {
      if (!address || !publicClient) throw new Error("Missing client");
      const [creator, id20, maxRecipients, totalPrincipal, allocatedYield, unallocatedYield] =
        await Promise.all([
          publicClient.readContract({
            address,
            abi: campaignReadAbi,
            functionName: "creator",
          }),
          publicClient.readContract({
            address,
            abi: campaignReadAbi,
            functionName: "id20",
          }),
          publicClient.readContract({
            address,
            abi: campaignReadAbi,
            functionName: "maxRecipients",
          }),
          publicClient.readContract({
            address,
            abi: campaignReadAbi,
            functionName: "totalPrincipal",
          }),
          publicClient.readContract({
            address,
            abi: campaignReadAbi,
            functionName: "allocatedYield",
          }),
          publicClient.readContract({
            address,
            abi: campaignReadAbi,
            functionName: "unallocatedYield",
          }),
        ]);

      const markets = getId20Markets();
      const market = markets.find(
        (m) => m.id20.toLowerCase() === (id20 as Address).toLowerCase(),
      );

      return {
        creator: creator as Address,
        id20: id20 as Address,
        maxRecipients: Number(maxRecipients),
        totalPrincipal: totalPrincipal as bigint,
        allocatedYield: allocatedYield as bigint,
        unallocatedYield: unallocatedYield as bigint,
        marketLabel: market?.label ?? "Id20 market",
        meta: readCampaignLocalMeta(address),
      };
    },
  });

  if (!address) {
    return (
      <p className="m-0 text-sm text-mute">Invalid campaign address.</p>
    );
  }

  if (query.isLoading) {
    return (
      <p className="m-0 text-sm text-mute">Loading campaign from chain…</p>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div className="rounded-2xl border border-forest/10 bg-white p-6">
        <h2 className="m-0 text-xl font-bold text-forest">Campaign not found</h2>
        <p className="m-0 mt-2 text-sm text-mute">
          {query.error instanceof Error
            ? query.error.message
            : "Could not read this address as a Campaign clone."}
        </p>
        <Link
          href="/app/campaigns"
          className="inline-flex mt-4 text-sm font-semibold text-forest hover:underline"
        >
          ← Back to campaigns
        </Link>
      </div>
    );
  }

  const data = query.data;
  const title = campaignDisplayName({
    address,
    metaName: data.meta?.name,
  });
  const status = campaignStatusFromFunds(data.totalPrincipal);
  const explorer = getExplorerAddressUrl(chainId, address);

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-2xl border border-forest/10 bg-white p-6">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <StatusPill status={status} />
          <span className="font-mono text-xs text-mute">
            {data.maxRecipients} seats · creator {shortAddress(data.creator)}
          </span>
        </div>
        <h2 className="m-0 text-[28px] font-bold tracking-tight text-forest">
          {title}
        </h2>
        <p className="m-0 mt-2 max-w-prose text-sm leading-relaxed text-mute">
          {data.meta?.description?.trim() ||
            `${data.marketLabel}. Creator allocates unallocated Id20 yield to recipients; sponsors deposit principal that stays withdrawable.`}
        </p>
        <p className="m-0 mt-3 font-mono text-xs text-mute">
          {address}
          {explorer ? (
            <>
              {" · "}
              <a
                href={explorer}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-forest hover:underline"
              >
                Explorer ↗
              </a>
            </>
          ) : null}
        </p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <Link
            href="/app/campaigns"
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/20 bg-white text-[13px] font-semibold text-forest hover:border-forest/35"
          >
            ← Campaigns
          </Link>
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <AppStat
          label="Unallocated yield"
          value={formatId20Amount(data.unallocatedYield)}
          meta="Available to allocate"
        />
        <AppStat
          label="Allocated"
          value={formatId20Amount(data.allocatedYield)}
          meta="Awaiting recipient claims"
        />
        <AppStat
          label="Principal"
          value={formatId20Amount(data.totalPrincipal)}
          meta={`${formatUnits(data.totalPrincipal, 18)} raw · ${data.marketLabel}`}
        />
      </section>
    </div>
  );
}
