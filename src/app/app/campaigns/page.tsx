import type { Metadata } from "next";
import { AppPagePlaceholder } from "@/components/app/AppPagePlaceholder";

export const metadata: Metadata = {
  title: "Campaigns",
};

export default function CampaignsPage() {
  return (
    <AppPagePlaceholder
      title="Your campaigns"
      lede="Sponsor campaigns funded by Earn yield will list here. Shell and account drawer are live — campaign data comes next."
    />
  );
}
