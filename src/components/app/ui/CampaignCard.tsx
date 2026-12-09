import Link from "next/link";
import type { Campaign } from "@/lib/app/mock-data";
import { StatusPill } from "./StatusPill";

export function CampaignCard({ campaign }: { campaign: Campaign }) {
  return (
    <article className="flex flex-col gap-2.5 rounded-2xl border border-forest/10 bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <StatusPill status={campaign.status} />
        <span className="font-mono text-[11px] text-mute">{campaign.seats}</span>
      </div>
      <h3 className="m-0 text-lg font-bold tracking-tight text-forest">
        {campaign.title}
      </h3>
      <p className="m-0 flex-1 text-sm leading-relaxed text-mute">
        {campaign.body}
      </p>
      <div className="flex items-center justify-between gap-2 border-t border-forest/10 pt-2">
        <span className="font-mono text-xs font-medium text-forest">
          {campaign.yieldLabel}
        </span>
        <Link
          href={`/app/campaigns/${campaign.id}`}
          className="text-sm font-bold text-forest hover:underline underline-offset-2"
        >
          View →
        </Link>
      </div>
    </article>
  );
}
