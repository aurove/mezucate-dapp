import type { Metadata } from "next";
import { AppStat } from "@/components/app/ui/AppStat";
import { ClaimRow } from "@/components/app/ui/ClaimRow";
import { Panel } from "@/components/app/ui/Panel";
import { StatusPill } from "@/components/app/ui/StatusPill";
import {
  MOCK_CLAIMS_HISTORY,
  MOCK_CLAIMS_READY,
} from "@/lib/app/mock-data";

export const metadata: Metadata = {
  title: "Claims",
};

export default function ClaimsPage() {
  return (
    <div className="flex flex-col gap-5">
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <AppStat
          label="Claimable now"
          value="16.90"
          meta="mUSD across 2 campaigns"
        />
        <AppStat label="Claimed lifetime" value="54.20" meta="mUSD" />
        <AppStat
          label="Pending allocation"
          value="—"
          meta="Wait for creator picks"
        />
      </section>

      <Panel title="Ready to claim">
        {MOCK_CLAIMS_READY.map((claim) => (
          <ClaimRow key={claim.id} claim={claim} />
        ))}
      </Panel>

      <Panel title="History">
        {MOCK_CLAIMS_HISTORY.map((claim) => (
          <div
            key={claim.id}
            className="grid grid-cols-1 sm:grid-cols-[1.4fr_0.8fr_0.7fr_0.6fr] gap-3 sm:gap-4 items-center px-5 py-4 border-b border-forest/10 last:border-b-0"
          >
            <div>
              <p className="m-0 text-sm font-bold text-forest">{claim.title}</p>
              <p className="m-0 mt-1 text-xs text-mute">{claim.sub}</p>
            </div>
            <StatusPill status="Claimed" />
            <span className="font-mono text-xs text-mute">{claim.amount}</span>
            <span className="font-mono text-xs text-mute">—</span>
          </div>
        ))}
      </Panel>
    </div>
  );
}
