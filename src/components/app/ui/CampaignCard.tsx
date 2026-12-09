import Link from "next/link";
import {
  campaignDisplayName,
  campaignStatusFromFunds,
  formatId20Amount,
  type CampaignSummary,
} from "@/lib/campaigns";
import { shortAddress } from "@/lib/web3/format";
import { StatusPill } from "./StatusPill";

export function CampaignCard({ campaign }: { campaign: CampaignSummary }) {
  const title = campaignDisplayName({
    address: campaign.address,
    metaName: campaign.meta?.name,
  });
  const status = campaignStatusFromFunds(campaign.totalPrincipal);

  return (
    <article className="flex flex-col gap-2.5 rounded-2xl border border-forest/10 bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <StatusPill status={status} />
        <span className="font-mono text-[11px] text-mute">
          {campaign.maxRecipients} seats
        </span>
      </div>
      <h3 className="m-0 text-lg font-bold tracking-tight text-forest">
        {title}
      </h3>
      <p className="m-0 flex-1 text-sm leading-relaxed text-mute">
        {campaign.meta?.description?.trim() ||
          `${campaign.marketLabel} · creator ${shortAddress(campaign.creator)}`}
      </p>
      <div className="flex items-center justify-between gap-2 border-t border-forest/10 pt-2">
        <span className="font-mono text-xs font-medium text-forest">
          {formatId20Amount(campaign.unallocatedYield)} unalloc ·{" "}
          {formatId20Amount(campaign.totalPrincipal)} principal
        </span>
        <Link
          href={`/app/campaigns/${campaign.address}`}
          className="text-sm font-bold text-forest hover:underline underline-offset-2"
        >
          View →
        </Link>
      </div>
    </article>
  );
}
