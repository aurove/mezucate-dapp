"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type Address, getAddress, isAddress } from "viem";
import { useAccount, useChainId, usePublicClient } from "wagmi";
import { EmptyState } from "@/components/app/ui/EmptyState";
import { StatusPill } from "@/components/app/ui/StatusPill";
import { UsdAmount } from "@/components/app/ui/UsdAmount";
import {
  campaignDisplayName,
  campaignStatusFromFunds,
  fetchCampaignDetail,
  formatRpcError,
} from "@/lib/campaigns";
import { fetchCampaignMeta } from "@/lib/storage/client";
import { shortAddress } from "@/lib/web3/format";
import { ClaimPanel } from "./ClaimPanel";

type Props = {
  address: Address | string;
  backHref?: string;
};

export function CampaignClaimView({
  address: addressInput,
  backHref,
}: Props) {
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { address: viewer } = useAccount();
  const queryClient = useQueryClient();

  const campaignAddress = isAddress(addressInput)
    ? getAddress(addressInput)
    : null;
  const campaignBack =
    backHref ??
    (campaignAddress ? `/app/campaigns/${campaignAddress}` : "/app/campaigns");

  const query = useQuery({
    queryKey: ["campaign-view", chainId, campaignAddress, viewer ?? "anon"],
    enabled: Boolean(campaignAddress && publicClient),
    queryFn: async () => {
      if (!campaignAddress || !publicClient) {
        throw new Error("Missing client");
      }
      return fetchCampaignDetail(
        publicClient,
        chainId,
        campaignAddress,
        viewer ?? null,
      );
    },
    staleTime: 10_000,
  });

  const metaQuery = useQuery({
    queryKey: ["campaign-meta", chainId, campaignAddress],
    enabled: Boolean(campaignAddress),
    queryFn: () => fetchCampaignMeta(campaignAddress!, chainId),
    staleTime: 15_000,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["campaign-view"] });
    void queryClient.invalidateQueries({ queryKey: ["campaigns-claims"] });
  };

  if (!campaignAddress) {
    return (
      <EmptyState
        eyebrow="Claim"
        title="Invalid address"
        body="Claim links must use a campaign contract address."
        actionHref="/app/claims"
        actionLabel="All claims"
      />
    );
  }

  if (query.isLoading) {
    const pendingName =
      metaQuery.data?.campaign?.name?.trim() ||
      shortAddress(campaignAddress);
    return (
      <div className="flex flex-col gap-3">
        <h2 className="m-0 text-[22px] font-bold tracking-tight text-forest break-words">
          {pendingName}
        </h2>
        <p className="m-0 text-sm text-mute">Loading claim from chain…</p>
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <EmptyState
        eyebrow="Claim"
        title="Could not load campaign"
        body={
          query.error
            ? formatRpcError(query.error)
            : "This address may not be a Campaign clone on the current network."
        }
        actionHref={campaignBack}
        actionLabel="Back to campaign"
      />
    );
  }

  const detail = query.data;
  const storedMeta = metaQuery.data?.campaign;
  const title = campaignDisplayName({
    address: detail.address,
    metaName: storedMeta?.name ?? detail.meta?.name,
  });
  const status = campaignStatusFromFunds(detail.totalPrincipal);

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-2xl border border-forest/10 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <p className="mono-label text-tan m-0">Claim</p>
          <StatusPill status={status} />
        </div>
        <h2 className="m-0 text-[28px] font-bold tracking-tight text-forest break-words">
          {title}
        </h2>
        <p className="m-0 mt-2 text-sm text-mute">
          Claim allocated {detail.id20Symbol} creator rewards for yourself or
          another recipient on {shortAddress(detail.address)}. Your share:
        </p>
        <div className="mt-2">
          <UsdAmount
            amount={detail.viewerShareOf}
            decimals={detail.id20Decimals}
            marketKey={detail.marketKey}
            symbol={detail.id20Symbol}
            layout="inline"
          />
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href={campaignBack}
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/20 bg-white text-[13px] font-semibold text-forest hover:border-forest/35"
          >
            <ArrowLeft className="size-3.5 mr-1.5" aria-hidden />
            Campaign
          </Link>
          <Link
            href="/app/claims"
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 text-[13px] font-semibold text-forest"
          >
            All claims
          </Link>
        </div>
      </section>

      <ClaimPanel detail={detail} onDone={refresh} />
    </div>
  );
}
