import type { CampaignSummary } from "@/lib/campaigns";
import { CampaignRow } from "@/components/app/ui/CampaignRow";

export function CreatedCampaignRow({
  campaign,
  proofCount,
}: {
  campaign: CampaignSummary;
  proofCount?: number | null;
}) {
  return <CampaignRow campaign={campaign} proofCount={proofCount} />;
}
