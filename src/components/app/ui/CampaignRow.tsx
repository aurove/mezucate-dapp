import Link from "next/link";
import type { Campaign } from "@/lib/app/mock-data";
import { StatusPill } from "./StatusPill";

export function CampaignRow({ campaign }: { campaign: Campaign }) {
  return (
    <Link
      href={`/app/campaigns/${campaign.id}`}
      className="grid grid-cols-1 sm:grid-cols-[1.4fr_0.8fr_0.7fr_0.6fr] gap-3 sm:gap-4 items-center px-5 py-4 border-b border-forest/10 last:border-b-0 hover:bg-cream/60 transition-colors"
    >
      <div className="min-w-0">
        <p className="m-0 text-sm font-bold text-forest">{campaign.title}</p>
        <p className="m-0 mt-1 text-xs text-mute">{campaign.role}</p>
      </div>
      <div>
        <StatusPill status={campaign.status} />
      </div>
      <span className="font-mono text-xs text-mute">
        {campaign.unallocLabel ?? campaign.yieldLabel}
      </span>
      <span className="font-mono text-xs text-mute">
        {campaign.status === "Closed" ? "—" : campaign.seats}
      </span>
    </Link>
  );
}
