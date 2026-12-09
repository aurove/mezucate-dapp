import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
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
  const campaign = MOCK_CAMPAIGNS.find((c) => c.id === id);
  return { title: campaign?.title ?? "Campaign" };
}

export default async function CampaignDetailPage({ params }: PageProps) {
  const { id } = await params;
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

      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-5 items-start">
        <section className="rounded-2xl border border-forest/10 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-forest/10">
            <h2 className="m-0 text-lg font-bold text-forest">
              Recent allocations
            </h2>
          </div>
          <div className="hidden sm:grid grid-cols-[1.2fr_1fr_0.7fr_0.7fr] gap-4 px-5 py-2.5 mono-label text-tan border-b border-forest/10">
            <span>Recipient</span>
            <span>Amount</span>
            <span>Status</span>
            <span />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr_0.7fr_0.7fr] gap-3 sm:gap-4 items-center px-5 py-4 border-b border-forest/10">
            <span className="font-mono text-xs text-mute">0x91c4…aa12</span>
            <span className="font-mono text-xs text-mute">6.00 mUSD</span>
            <StatusPill status="Claimable" />
            <Link
              href="/app/claims"
              className="text-sm font-semibold text-forest hover:underline underline-offset-2"
            >
              Claim →
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr_0.7fr_0.7fr] gap-3 sm:gap-4 items-center px-5 py-4">
            <span className="font-mono text-xs text-mute">0x33f0…81bc</span>
            <span className="font-mono text-xs text-mute">4.50 mUSD</span>
            <StatusPill status="Claimed" />
            <span className="font-mono text-xs text-mute">—</span>
          </div>
        </section>

        <section className="rounded-2xl border border-forest/10 bg-white p-5">
          <h2 className="m-0 mb-3 text-lg font-bold text-forest">How it works</h2>
          <ul className="m-0 p-0 list-none">
            {[
              ["Sponsors deposit via Earn / Id20", "01"],
              ["Yield accrues as unallocated", "02"],
              ["Creator allocates amounts", "03"],
              ["Anyone can claim for recipient", "04"],
            ].map(([label, step]) => (
              <li
                key={step}
                className="flex justify-between gap-3 py-3 border-b border-forest/10 last:border-b-0 text-sm"
              >
                <span className="text-forest">{label}</span>
                <span className="font-mono text-xs text-mute">{step}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
