import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  campaignDisplayName,
  campaignStatusFromFunds,
  type CampaignSummary,
} from "@/lib/campaigns";
import {
  markdownToPlainText,
  truncatePlainText,
} from "@/lib/markdown/plain";
import { shortAddress } from "@/lib/web3/format";
import { StatusPill } from "./StatusPill";
import { UnverifiedBadge } from "./UnverifiedBadge";
import { UsdAmount } from "./UsdAmount";

export function CampaignCard({ campaign }: { campaign: CampaignSummary }) {
  const title = campaignDisplayName({
    address: campaign.address,
    metaName: campaign.meta?.name,
  });
  const status = campaignStatusFromFunds(campaign.totalPrincipal);
  const descriptionPlain = campaign.meta?.description?.trim()
    ? truncatePlainText(markdownToPlainText(campaign.meta.description), 140)
    : `${campaign.marketLabel} · brand ${shortAddress(campaign.creator)}`;

  return (
    <article className="flex min-w-0 flex-col gap-2.5 overflow-hidden rounded-2xl border border-forest/10 bg-white p-5">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <StatusPill status={status} />
          <UnverifiedBadge />
        </div>
        <span className="shrink-0 font-mono text-[11px] text-mute">
          {campaign.maxRecipients} winner seats
        </span>
      </div>
      <h3 className="m-0 text-lg font-bold tracking-tight text-forest break-words">
        {title}
      </h3>
      <p className="m-0 flex-1 text-sm leading-relaxed text-mute break-words [overflow-wrap:anywhere]">
        {descriptionPlain}
      </p>
      <p className="m-0 font-mono text-[11px] text-mute">
        Brand wallet {shortAddress(campaign.creator)} · not an endorsed project identity
      </p>
      <div className="flex min-w-0 flex-col gap-2 border-t border-forest/10 pt-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="grid min-w-0 grid-cols-2 gap-3">
          <div className="min-w-0">
            <p className="mono-label text-tan m-0 mb-1">Unalloc</p>
            <UsdAmount
              amount={campaign.unallocatedYield}
              marketKey={campaign.marketKey}
              layout="stack"
            />
          </div>
          <div className="min-w-0">
            <p className="mono-label text-tan m-0 mb-1">Principal</p>
            <UsdAmount
              amount={campaign.totalPrincipal}
              marketKey={campaign.marketKey}
              layout="stack"
            />
          </div>
        </div>
        <Link
          href={`/app/campaigns/${campaign.address}`}
          className="inline-flex items-center gap-1 text-sm font-bold text-forest hover:underline underline-offset-2"
        >
          View <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
    </article>
  );
}
