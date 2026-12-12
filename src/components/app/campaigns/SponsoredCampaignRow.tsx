import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  campaignDisplayName,
  type SponsoredCampaign,
} from "@/lib/campaigns";
import { shortAddress } from "@/lib/web3/format";
import { UsdAmount } from "@/components/app/ui/UsdAmount";

export function SponsoredCampaignRow({
  campaign,
}: {
  campaign: SponsoredCampaign;
}) {
  const title = campaignDisplayName({
    address: campaign.address,
    metaName: campaign.meta?.name,
  });

  return (
    <Link
      href={`/app/campaigns/${campaign.address}`}
      className="grid grid-cols-1 sm:grid-cols-[1.4fr_0.7fr_0.9fr_0.5fr] gap-3 sm:gap-4 items-center px-5 py-4 border-b border-forest/10 last:border-b-0 hover:bg-cream/60 transition-colors"
    >
      <div className="min-w-0">
        <p className="m-0 text-sm font-bold text-forest truncate">{title}</p>
        <p className="m-0 mt-1 text-xs text-mute break-words">
          {campaign.marketLabel} · {shortAddress(campaign.address)}
        </p>
      </div>
      <span className="min-w-0 font-mono text-xs text-mute">
        {campaign.positionCount} position
        {campaign.positionCount === 1 ? "" : "s"}
      </span>
      <div className="min-w-0">
        <span className="mono-label text-tan mr-1">Your principal</span>
        <UsdAmount
          amount={campaign.sponsoredPrincipal}
          marketKey={campaign.marketKey}
          layout="inline"
        />
      </div>
      <span className="inline-flex min-w-0 items-center gap-1 text-sm font-bold text-forest sm:justify-end">
        Open <ArrowRight className="size-3.5" aria-hidden />
      </span>
    </Link>
  );
}
