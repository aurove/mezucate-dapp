import type { Metadata } from "next";
import { CampaignsList } from "@/components/app/campaigns/CampaignsList";

export const metadata: Metadata = {
  title: "Campaigns",
};

export default function CampaignsPage() {
  return <CampaignsList />;
}
