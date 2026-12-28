"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink, X as CloseIcon } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type Address,
  getAddress,
  isAddress,
} from "viem";
import { useAccount, useChainId, usePublicClient } from "wagmi";
import { AppStat } from "@/components/app/ui/AppStat";
import { CampaignMarkdown } from "@/components/app/ui/CampaignMarkdown";
import { EmptyState } from "@/components/app/ui/EmptyState";
import { StatusPill } from "@/components/app/ui/StatusPill";
import { UnverifiedBadge } from "@/components/app/ui/UnverifiedBadge";
import {
  campaignDisplayName,
  campaignStatusFromFunds,
  campaignSupportsMerkle,
  fetchCampaignDetail,
  formatRpcError,
  type CampaignDetail,
} from "@/lib/campaigns";
import { getExplorerAddressUrl } from "@/lib/notifications/urls";
import {
  fetchCampaignMeta,
  type CampaignMetaDto,
} from "@/lib/storage/client";
import { getId20Markets } from "@/lib/markets/id20";
import { getAppChain } from "@/lib/web3/chains";
import { addressesMatch, shortAddress } from "@/lib/web3/format";
import { UsdAmount } from "@/components/app/ui/UsdAmount";
import { ShareButton } from "@/components/ui/ShareButton";
import { absoluteUrl } from "@/lib/site";
import { CampaignSideDrawer } from "./CampaignSideDrawer";
import { ContributionPanel } from "./ContributionPanel";
import { CreatorPanel } from "./CreatorPanel";
import { MigrateLegacyCampaignPanel } from "./MigrateLegacyCampaignPanel";
import { ProofThread } from "./ProofThread";
import { SponsorPanel } from "./SponsorPanel";

function bigintOrZero(value: string | null | undefined): bigint {
  if (value == null || value === "") return BigInt(0);
  try {
    return BigInt(value);
  } catch {
    return BigInt(0);
  }
}

function marketForId20(id20: Address): { key: string | null; label: string } {
  const match = getId20Markets().find(
    (m) => m.id20.toLowerCase() === id20.toLowerCase(),
  );
  return match
    ? { key: match.key, label: match.label }
    : { key: null, label: "Id20 market" };
}

/** Paint shared funds from Postgres while chain detail is still loading. */
function detailShellFromMeta(
  campaignAddress: Address,
  dto: CampaignMetaDto,
): CampaignDetail | null {
  if (!dto.creator || !dto.id20 || !dto.gauge) {
    return null;
  }
  const id20 = getAddress(dto.id20);
  const market = marketForId20(id20);
  const registry = dto.registry ? getAddress(dto.registry) : campaignAddress;
  return {
    address: campaignAddress,
    creator: getAddress(dto.creator),
    id20,
    gauge: getAddress(dto.gauge),
    registry,
    maxRecipients: dto.maxRecipients ?? 0,
    blockNumber: BigInt(dto.createBlockNumber ?? 0),
    transactionHash: (dto.createdTxHash as `0x${string}` | null) ?? null,
    totalPrincipal: bigintOrZero(dto.totalPrincipal),
    allocatedYield: bigintOrZero(dto.allocatedYield),
    unallocatedYield: bigintOrZero(dto.unallocatedYield),
    accruedYield: bigintOrZero(dto.accruedYield),
    marketLabel: market.label,
    marketKey: dto.marketKey ?? market.key,
    meta: dto.name
      ? {
          name: dto.name,
          description: dto.description,
          market: dto.marketKey ?? market.key ?? "",
          createdAt: Date.parse(dto.createdAt) || 0,
          txHash: dto.createdTxHash,
        }
      : null,
    id20Symbol: dto.id20Symbol ?? "Id20",
    id20Decimals: dto.id20Decimals ?? 18,
    viewerShareOf: BigInt(0),
    viewerId20Balance: BigInt(0),
    viewerId20Allowance: BigInt(0),
    viewerPositions: [],
    recentAllocations: [],
  };
}

type Props = {
  address: Address | string;
  backHref?: string;
};

type CampaignDrawerId = "sponsor" | "creator" | "proofs";

function heroActionClass(active: boolean) {
  return [
    "flex w-full min-h-11 min-w-0 items-center justify-between gap-1.5 sm:gap-2",
    "rounded-2xl sm:rounded-full border px-3 sm:px-4 py-2.5 text-left transition-colors",
    active
      ? "border-forest bg-forest text-cream"
      : "border-forest/15 bg-cream-2 text-forest hover:border-forest/30",
  ].join(" ");
}

function HeroActionButton({
  label,
  hint,
  active,
  onClick,
  href,
}: {
  label: string;
  hint: string;
  active?: boolean;
  onClick?: () => void;
  /** When set, renders a link instead of a drawer toggle. */
  href?: string;
}) {
  const inner = (
    <>
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold truncate">{label}</span>
        <span
          className={[
            "block text-[11px] truncate",
            active ? "text-cream/75" : "text-mute",
          ].join(" ")}
        >
          {hint}
        </span>
      </span>
      <span className="shrink-0 opacity-70" aria-hidden>
        {href ? (
          <ExternalLink className="size-4" aria-hidden />
        ) : active ? (
          <CloseIcon className="size-4" aria-hidden />
        ) : (
          <ArrowRight className="size-4" aria-hidden />
        )}
      </span>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={heroActionClass(false)}>
        {inner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={Boolean(active)}
      className={heroActionClass(Boolean(active))}
    >
      {inner}
    </button>
  );
}

function RoleBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center min-h-7 px-2.5 rounded-full bg-sage/25 text-forest-deep text-[11px] font-bold">
      {label}
    </span>
  );
}

export function CampaignView({
  address: addressInput,
  backHref = "/app/campaigns",
}: Props) {
  const router = useRouter();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { address: viewer } = useAccount();
  const queryClient = useQueryClient();
  const appChain = getAppChain();
  const [drawer, setDrawer] = useState<CampaignDrawerId | null>(null);

  const goBack = () => {
    if (typeof window === "undefined") {
      router.push(backHref);
      return;
    }
    // Next App Router tracks navigation depth on history.state.idx when present.
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    const hasPrior =
      typeof idx === "number" ? idx > 0 : window.history.length > 1;
    if (hasPrior) {
      router.back();
      return;
    }
    router.push(backHref);
  };

  const toggleDrawer = (id: CampaignDrawerId) => {
    setDrawer((prev) => (prev === id ? null : id));
  };

  const campaignAddress = isAddress(addressInput)
    ? getAddress(addressInput)
    : null;

  const queryKey = [
    "campaign-view",
    chainId,
    campaignAddress,
    viewer ?? "anon",
  ] as const;

  const query = useQuery({
    queryKey,
    enabled: Boolean(campaignAddress && publicClient),
    queryFn: async () => {
      if (!campaignAddress || !publicClient) {
        throw new Error("Missing campaign or client");
      }
      return fetchCampaignDetail(
        publicClient,
        chainId,
        campaignAddress,
        viewer,
      );
    },
    staleTime: 10_000,
    refetchOnWindowFocus: true,
  });

  const metaQuery = useQuery({
    queryKey: ["campaign-meta", chainId, campaignAddress],
    enabled: Boolean(campaignAddress),
    queryFn: async () => {
      if (!campaignAddress) return null;
      return fetchCampaignMeta(campaignAddress, chainId);
    },
    staleTime: 15_000,
  });

  const merkleQuery = useQuery({
    queryKey: ["campaign-merkle", chainId, campaignAddress],
    enabled: Boolean(campaignAddress && publicClient),
    queryFn: async () => {
      if (!campaignAddress || !publicClient) {
        throw new Error("Missing campaign or client");
      }
      return campaignSupportsMerkle(publicClient, campaignAddress);
    },
    staleTime: 30_000,
  });

  const dbShell = useMemo(() => {
    if (!campaignAddress || !metaQuery.data?.campaign) return null;
    return detailShellFromMeta(campaignAddress, metaQuery.data.campaign);
  }, [campaignAddress, metaQuery.data?.campaign]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["campaign-view"] });
    void queryClient.invalidateQueries({ queryKey: ["campaign-meta"] });
    void queryClient.invalidateQueries({ queryKey: ["campaign-proofs"] });
    void queryClient.invalidateQueries({ queryKey: ["campaign-proof-counts"] });
    void queryClient.invalidateQueries({ queryKey: ["campaigns-created-by"] });
    void queryClient.invalidateQueries({ queryKey: ["campaigns-sponsored-by"] });
    void queryClient.invalidateQueries({ queryKey: ["campaigns-discover"] });
    void queryClient.invalidateQueries({ queryKey: ["campaigns-claims"] });
  };

  if (!campaignAddress) {
    return (
      <EmptyState
        eyebrow="Campaign"
        title="Invalid address"
        body="Campaign links must use a contract address."
        actionHref={backHref}
        actionLabel="Back"
      />
    );
  }

  if (query.isLoading && !dbShell) {
    const pendingName =
      metaQuery.data?.campaign?.name?.trim() ||
      shortAddress(campaignAddress);
    const pendingDescription =
      metaQuery.data?.campaign?.description?.trim() || null;
    return (
      <div className="flex flex-col gap-5">
        <section className="rounded-2xl border border-forest/10 bg-white p-5 sm:p-6">
          <h2 className="m-0 text-[28px] font-bold tracking-tight text-forest break-words">
            {pendingName}
          </h2>
          {pendingDescription ? (
            <div className="mt-2">
              <CampaignMarkdown source={pendingDescription} />
            </div>
          ) : null}
          <p className="m-0 mt-4 text-sm text-mute">
            Loading campaign from chain…
          </p>
        </section>
      </div>
    );
  }

  if ((query.isError || !query.data) && !dbShell) {
    return (
      <EmptyState
        eyebrow="Read failed"
        title="Could not load campaign"
        body={
          query.error
            ? formatRpcError(query.error)
            : "This address may not be a Campaign clone on the current network."
        }
        actionHref={backHref}
        actionLabel="Back"
      />
    );
  }

  const detail = query.data ?? dbShell!;
  const chainPending = query.isLoading && Boolean(dbShell);
  const storedMeta = metaQuery.data?.campaign;
  const title = campaignDisplayName({
    address: detail.address,
    metaName: storedMeta?.name ?? detail.meta?.name,
  });
  const description =
    storedMeta?.description?.trim() ||
    detail.meta?.description?.trim() ||
    `Sponsors deposit ${detail.id20Symbol} or donate BTC/MEZO (Earn-wrap) / MUSD (swap) as Id20 into the campaign. Principal stays withdrawable. The campaign owner rewards verified creator content from unallocated yield; creators claim Id20 and can cash out to MUSD.`;
  const status = campaignStatusFromFunds(detail.totalPrincipal);
  const explorer = getExplorerAddressUrl(chainId, detail.address);
  const isCreator = addressesMatch(viewer, detail.creator);
  const isSponsor = detail.viewerPositions.length > 0;
  const isContributor = detail.viewerShareOf > BigInt(0);

  const drawerTitle =
    drawer === "sponsor"
      ? "Sponsor"
      : drawer === "creator"
        ? "Brand"
        : drawer === "proofs"
          ? "Weekly content proofs"
          : "";

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-2xl border border-forest/10 bg-white p-5 sm:p-6">
        <div className="flex flex-col md:flex-row gap-5 md:gap-6 md:items-start">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <StatusPill status={status} />
              <UnverifiedBadge />
              {isCreator ? <RoleBadge label="You · brand" /> : null}
              {isSponsor ? <RoleBadge label="You · sponsor" /> : null}
              {isContributor ? <RoleBadge label="You · claimable" /> : null}
              <span className="font-mono text-xs text-mute">
                {detail.maxRecipients} winner seats · {detail.marketLabel}
              </span>
            </div>
            <h2 className="m-0 text-[28px] font-bold tracking-tight text-forest break-words">
              {title}
            </h2>
            <div className="mt-2">
              <CampaignMarkdown source={description} />
            </div>
            {storedMeta?.migratedTo ? (
              <div className="mt-4 rounded-2xl border border-tan/40 bg-tan/10 p-4">
                <p className="m-0 text-sm font-semibold text-forest">
                  This campaign has moved
                </p>
                <p className="m-0 mt-1 text-sm leading-relaxed text-mute">
                  {storedMeta.migrationNotice ||
                    "Continue on the Merkle replacement campaign."}
                </p>
                <Link
                  href={`/app/campaigns/${storedMeta.migratedTo}`}
                  className="mt-2 inline-flex text-sm font-semibold text-forest underline"
                >
                  Open {shortAddress(storedMeta.migratedTo)}
                </Link>
              </div>
            ) : null}
            {storedMeta?.migratedFrom ? (
              <div className="mt-4 rounded-2xl border border-forest/10 bg-cream p-4">
                <p className="m-0 text-sm font-semibold text-forest">
                  Continues a legacy campaign
                </p>
                <p className="m-0 mt-1 text-sm leading-relaxed text-mute">
                  {storedMeta.migrationNotice ||
                    "This Merkle campaign replaces an earlier ballot campaign."}
                </p>
                <Link
                  href={`/app/campaigns/${storedMeta.migratedFrom}`}
                  className="mt-2 inline-flex text-sm font-semibold text-forest underline"
                >
                  Open {shortAddress(storedMeta.migratedFrom)}
                </Link>
              </div>
            ) : null}
            <dl className="m-0 mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono text-mute">
              <div>
                <dt className="inline text-tan">Campaign </dt>
                <dd className="inline m-0">
                  {shortAddress(detail.address)}
                  {explorer ? (
                    <>
                      {" · "}
                      <a
                        href={explorer}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-forest hover:underline"
                      >
                        Explorer <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                      </a>
                    </>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt className="inline text-tan">Brand </dt>
                <dd className="inline m-0">
                  {shortAddress(detail.creator)}
                  <span className="text-mute">
                    {" "}
                    · campaign owner ≠ endorsed project identity
                  </span>
                </dd>
              </div>
              <div>
                <dt className="inline text-tan">Id20 </dt>
                <dd className="inline m-0">{shortAddress(detail.id20)}</dd>
              </div>
              <div>
                <dt className="inline text-tan">Gauge </dt>
                <dd className="inline m-0">{shortAddress(detail.gauge)}</dd>
              </div>
              <div>
                <dt className="inline text-tan">Network </dt>
                <dd className="inline m-0">{appChain.name}</dd>
              </div>
            </dl>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={goBack}
                className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/20 bg-white text-[13px] font-semibold text-forest hover:border-forest/35"
              >
                <ArrowLeft className="size-3.5 mr-1.5" aria-hidden />
                Back
              </button>
              <ShareButton
                url={absoluteUrl(`/app/campaigns/${detail.address}`)}
                title={title}
              />
              {chainPending ? (
                <span className="text-xs text-mute">Refreshing from chain…</span>
              ) : null}
            </div>
          </div>

          {/* 2×2 grid on small screens; stacked column on md+ */}
          <div
            className="grid grid-cols-2 gap-2 w-full md:flex md:flex-col md:w-[220px] shrink-0"
            role="toolbar"
            aria-label="Campaign actions"
          >
            <HeroActionButton
              label="Sponsor"
              hint="Deposit · donate · withdraw"
              active={drawer === "sponsor"}
              onClick={() => toggleDrawer("sponsor")}
            />
            <HeroActionButton
              label="Brand"
              hint="Reward creators"
              active={drawer === "creator"}
              onClick={() => toggleDrawer("creator")}
            />
            <HeroActionButton
              label="Claim"
              hint="Cash out to MUSD"
              href="/app/claims"
            />
            <HeroActionButton
              label="Proofs"
              hint="Submit content proof"
              active={drawer === "proofs"}
              onClick={() => toggleDrawer("proofs")}
            />
          </div>
        </div>
      </section>

      {merkleQuery.data === false ? (
        <MigrateLegacyCampaignPanel
          detail={detail}
          name={title}
          description={description}
          marketKey={storedMeta?.marketKey ?? detail.marketKey}
          migratedTo={storedMeta?.migratedTo}
        />
      ) : null}

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <AppStat
          label="Principal"
          value={
            <UsdAmount
              amount={detail.totalPrincipal}
              decimals={detail.id20Decimals}
              marketKey={detail.marketKey}
              symbol={detail.id20Symbol}
              layout="stat"
            />
          }
          meta="Sponsors · USD"
        />
        <AppStat
          label="Unallocated yield"
          value={
            <UsdAmount
              amount={detail.unallocatedYield}
              decimals={detail.id20Decimals}
              marketKey={detail.marketKey}
              symbol={detail.id20Symbol}
              layout="stat"
            />
          }
          meta="Ready to allocate"
        />
        <AppStat
          label="Allocated"
          value={
            <UsdAmount
              amount={detail.allocatedYield}
              decimals={detail.id20Decimals}
              marketKey={detail.marketKey}
              symbol={detail.id20Symbol}
              layout="stat"
            />
          }
          meta="Awaiting claims"
        />
        <AppStat
          label="Accrued yield"
          value={
            <UsdAmount
              amount={detail.accruedYield}
              decimals={detail.id20Decimals}
              marketKey={detail.marketKey}
              symbol={detail.id20Symbol}
              layout="stat"
            />
          }
          meta="Balance above principal"
        />
      </section>

      <ProofThread
        campaign={detail.address}
        onSubmitClick={() => setDrawer("proofs")}
      />

      <CampaignSideDrawer
        open={drawer != null}
        title={drawerTitle}
        onClose={() => setDrawer(null)}
        tabs={[
          { id: "sponsor", label: "Sponsor" },
          { id: "creator", label: "Brand" },
          { id: "proofs", label: "Proofs" },
        ]}
        activeTabId={drawer ?? undefined}
        onTabChange={(id) => setDrawer(id as CampaignDrawerId)}
      >
        {drawer === "sponsor" ? (
          <SponsorPanel detail={detail} onDone={refresh} embedded />
        ) : null}
        {drawer === "creator" ? (
          <CreatorPanel detail={detail} onDone={refresh} embedded />
        ) : null}
        {drawer === "proofs" ? (
          <ContributionPanel campaign={detail.address} embedded />
        ) : null}
      </CampaignSideDrawer>
    </div>
  );
}
