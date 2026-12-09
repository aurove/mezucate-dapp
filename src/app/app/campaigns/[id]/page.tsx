import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isAddress } from "viem";
import { CampaignDetailLive } from "@/components/app/campaigns/CampaignDetailLive";
import { AppStat } from "@/components/app/ui/AppStat";
import { StatusPill } from "@/components/app/ui/StatusPill";
import { MOCK_CAMPAIGNS } from "@/lib/app/mock-data";

type PageProps = {
  params: Promise<{ id: string }>;
};

export function generateStaticParams() {
  return MOCK_CAMPAIGNS.map((c) => ({ id: c.id }));
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { id } = await params;
  if (isAddress(id)) {
    return { title: `Campaign ${id.slice(0, 6)}…${id.slice(-4)}` };
  }
  const campaign = MOCK_CAMPAIGNS.find((c) => c.id === id);
  return { title: campaign?.title ?? "Campaign" };
}

async function CampaignDetailBody({ params }: PageProps) {
  const { id } = await params;

  if (isAddress(id)) {
    return <CampaignDetailLive id={id} />;
  }

  const campaign = MOCK_CAMPAIGNS.find((c) => c.id === id);
  if (!campaign) notFound();

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-2xl border border-forest/10 bg-white p-6">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <StatusPill status={campaign.status} />
          <span className="inline-flex items-center min-h-7 px-2.5 rounded-full bg-tan/30 text-forest-deep text-[11px] font-bold">
            Epoch 12
          </span>
          <span className="font-mono text-xs text-mute">
            {campaign.seats} · creator 0xA1b2…9f3C
          </span>
        </div>
        <h2 className="m-0 text-[28px] font-bold tracking-tight text-forest">
          {campaign.title}
        </h2>
        <p className="m-0 mt-2 max-w-prose text-sm leading-relaxed text-mute">
          Reward quality builders shipping on Mezo. Sponsors fund from Aurove
          Earn yield; principal stays withdrawable. Creator allocates absolute
          mUSD amounts to selected recipients.
        </p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          <button
            type="button"
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep"
          >
            Contribute
          </button>
          <Link
            href="/app/claims"
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/20 bg-white text-[13px] font-semibold text-forest hover:border-forest/35"
          >
            Allocate rewards
          </Link>
          <button
            type="button"
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/12 bg-cream text-[13px] font-semibold text-forest hover:border-forest/25"
          >
            Deposit yield
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <AppStat
          label="Unallocated yield"
          value="42.0"
          meta="mUSD available to allocate"
        />
        <AppStat label="Allocated" value="18.5" meta="Awaiting claims" />
        <AppStat
          label="Principal"
          value="2.4 BTC"
          meta="Sponsors can withdraw anytime"
        />
      </section>
    </div>
  );
}

export default function CampaignDetailPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <p className="m-0 text-sm text-mute">Loading campaign…</p>
      }
    >
      <CampaignDetailBody params={params} />
    </Suspense>
  );
}
