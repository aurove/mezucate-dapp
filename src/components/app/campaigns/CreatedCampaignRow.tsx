import type { CampaignSummary } from "@/lib/campaigns";
import { CampaignRow } from "@/components/app/ui/CampaignRow";

export function CreatedCampaignRow({ campaign }: { campaign: CampaignSummary }) {
  return <CampaignRow campaign={campaign} />;
}
