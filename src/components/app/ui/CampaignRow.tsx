import Link from "next/link";
import {
  campaignDisplayName,
  campaignStatusFromFunds,
  type CampaignSummary,
} from "@/lib/campaigns";
import { shortAddress } from "@/lib/web3/format";
import { StatusPill } from "./StatusPill";
import { UnverifiedBadge } from "./UnverifiedBadge";
import { UsdAmount } from "./UsdAmount";

export function CampaignRow({
  campaign,
  proofCount,
}: {
  campaign: CampaignSummary;
  /** Total per-epoch proof submissions; omit while loading. */
  proofCount?: number | null;
}) {
  const title = campaignDisplayName({
    address: campaign.address,
    metaName: campaign.meta?.name,
  });
  const status = campaignStatusFromFunds(campaign.totalPrincipal);
  const proofsLabel =
    proofCount == null
      ? "—"
      : `${proofCount} proof${proofCount === 1 ? "" : "s"}`;

  return (
    <Link
      href={`/app/campaigns/${campaign.address}`}
      className="grid grid-cols-1 sm:grid-cols-[1.4fr_0.8fr_0.7fr_0.6fr] gap-3 sm:gap-4 items-center px-5 py-4 border-b border-forest/10 last:border-b-0 hover:bg-cream/60 transition-colors"
    >
      <div className="min-w-0">
        <p className="m-0 text-sm font-bold text-forest truncate">{title}</p>
        <p className="m-0 mt-1 text-xs text-mute break-words">
          {campaign.marketLabel} · creator {shortAddress(campaign.creator)} ·{" "}
          {shortAddress(campaign.address)}
        </p>
      </div>
      <div className="min-w-0 flex flex-wrap items-center gap-1.5">
        <StatusPill status={status} />
        <UnverifiedBadge />
      </div>
      <div className="min-w-0 flex flex-col gap-1.5">
        <div className="min-w-0">
          <span className="mono-label text-tan mr-1">Unalloc</span>
          <UsdAmount
            amount={campaign.unallocatedYield}
            marketKey={campaign.marketKey}
            layout="inline"
          />
        </div>
        <div className="min-w-0">
          <span className="mono-label text-tan mr-1">Principal</span>
          <UsdAmount
            amount={campaign.totalPrincipal}
            marketKey={campaign.marketKey}
            layout="inline"
          />
        </div>
      </div>
      <span className="min-w-0 font-mono text-xs text-mute break-words">
        {proofsLabel}
      </span>
    </Link>
  );
}
