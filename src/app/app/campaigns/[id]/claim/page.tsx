import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isAddress } from "viem";
import { CampaignClaimView } from "@/components/app/campaigns/CampaignClaimView";

type PageProps = {
  params: Promise<{ id: string }>;
};

export function generateStaticParams() {
  return [{ id: "0x8BF74846525C053489E21BF8E93787aD7f8f3179" }];
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { id } = await params;
  if (isAddress(id)) {
    return { title: `Claim ${id.slice(0, 6)}…${id.slice(-4)}` };
  }
  return { title: "Claim" };
}

async function ClaimBody({ params }: PageProps) {
  const { id } = await params;
  if (!isAddress(id)) notFound();
  return <CampaignClaimView address={id} />;
}

export default function CampaignClaimPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={<p className="m-0 text-sm text-mute">Loading claim…</p>}
    >
      <ClaimBody params={params} />
    </Suspense>
  );
}
