import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isAddress } from "viem";
import { CampaignView } from "@/components/app/campaigns/CampaignView";

type PageProps = {
  params: Promise<{ id: string }>;
};

/** At least one param required under Cache Components; other addresses stay dynamic. */
export function generateStaticParams() {
  return [
    { id: "0x8BF74846525C053489E21BF8E93787aD7f8f3179" },
  ];
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { id } = await params;
  if (isAddress(id)) {
    return { title: `Campaign ${id.slice(0, 6)}…${id.slice(-4)}` };
  }
  return { title: "Campaign" };
}

async function CampaignDetailBody({ params }: PageProps) {
  const { id } = await params;
  if (!isAddress(id)) notFound();
  return <CampaignView address={id} backHref="/app/campaigns" />;
}

export default function CampaignDetailPage({ params }: PageProps) {
  return (
    <Suspense fallback={<p className="m-0 text-sm text-mute">Loading campaign…</p>}>
      <CampaignDetailBody params={params} />
    </Suspense>
  );
}
