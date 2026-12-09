import type { Metadata } from "next";
import { AppStat } from "@/components/app/ui/AppStat";
import { CampaignRow } from "@/components/app/ui/CampaignRow";
import { Panel } from "@/components/app/ui/Panel";
import { MOCK_SPONSORED } from "@/lib/app/mock-data";

export const metadata: Metadata = {
  title: "Campaigns",
};

export default function CampaignsPage() {
  return (
    <div className="flex flex-col gap-5">
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <AppStat
          label="Active campaigns"
          value="6"
          meta="2 you sponsor"
        />
        <AppStat
          label="Unclaimed mUSD"
          value="128.4"
          meta="Across 3 campaigns"
        />
        <AppStat
          label="This epoch"
          value="4d 6h"
          meta="Until selection closes"
        />
      </section>

      <Panel title="Your campaigns" href="/app/discover" linkLabel="View all →">
        {MOCK_SPONSORED.map((campaign) => (
          <CampaignRow key={campaign.id} campaign={campaign} />
        ))}
      </Panel>
    </div>
  );
}
