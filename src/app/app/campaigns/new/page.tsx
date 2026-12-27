import type { Metadata } from "next";
import { NewCampaignForm } from "@/components/app/campaigns/NewCampaignForm";

export const metadata: Metadata = {
  title: "Launch a campaign",
};

export default function NewCampaignPage() {
  return <NewCampaignForm />;
}
