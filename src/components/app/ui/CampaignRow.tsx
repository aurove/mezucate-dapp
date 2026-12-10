import Link from "next/link";
import {
  campaignDisplayName,
  campaignStatusFromFunds,
  formatId20Amount,
  type CampaignSummary,
} from "@/lib/campaigns";
import { shortAddress } from "@/lib/web3/format";
import { StatusPill } from "./StatusPill";

export function CampaignRow({ campaign }: { campaign: CampaignSummary }) {
  const title = campaignDisplayName({
    address: campaign.address,
    metaName: campaign.meta?.name,
  });
  const status = campaignStatusFromFunds(campaign.totalPrincipal);

  return (
    <Link
      href={`/app/campaigns/${campaign.address}`}
      className="grid grid-cols-1 sm:grid-cols-[1.4fr_0.8fr_0.7fr_0.6fr] gap-3 sm:gap-4 items-center px-5 py-4 border-b border-forest/10 last:border-b-0 hover:bg-cream/60 transition-colors"
    >
      <div className="min-w-0">
        <p className="m-0 text-sm font-bold text-forest truncate">{title}</p>
        <p className="m-0 mt-1 text-xs text-mute break-words">
          {campaign.marketLabel} · {shortAddress(campaign.address)}
        </p>
      </div>
      <div className="min-w-0">
        <StatusPill status={status} />
      </div>
      <span className="min-w-0 font-mono text-xs text-mute break-words [overflow-wrap:anywhere]">
        {formatId20Amount(campaign.unallocatedYield)} unalloc ·{" "}
        {formatId20Amount(campaign.totalPrincipal)} principal
      </span>
      <span className="min-w-0 font-mono text-xs text-mute break-words">
        {campaign.maxRecipients} seats
      </span>
    </Link>
  );
}
