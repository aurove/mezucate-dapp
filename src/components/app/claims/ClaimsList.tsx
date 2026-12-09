"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useAccount, useChainId, usePublicClient } from "wagmi";
import { AppStat } from "@/components/app/ui/AppStat";
import { EmptyState } from "@/components/app/ui/EmptyState";
import { Panel } from "@/components/app/ui/Panel";
import { StatusPill } from "@/components/app/ui/StatusPill";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import {
  campaignAbi,
  campaignDisplayName,
  fetchCampaignsWithShareFor,
  formatId20Amount,
} from "@/lib/campaigns";
import {
  TransactionFlowButton,
  makeAddressWriteStep,
} from "@/lib/tx-flow";
import { shortAddress } from "@/lib/web3/format";

export function ClaimsList() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { openDrawer } = useUserDrawer();

  const query = useQuery({
    queryKey: ["campaigns-claims", chainId, address],
    enabled: Boolean(address && publicClient),
    queryFn: async () => {
      if (!address || !publicClient) return [];
      return fetchCampaignsWithShareFor(publicClient, chainId, address);
    },
    staleTime: 15_000,
  });

  const rows = query.data ?? [];
  const total = rows.reduce((s, r) => s + r.shareOf, BigInt(0));

  if (!isConnected) {
    return (
      <div className="flex flex-col gap-3">
        <EmptyState
          eyebrow="Claims"
          title="Connect to see claimable yield"
          body="We scan campaigns for your shareOf balance and let you claim from each campaign page."
        />
        <button
          type="button"
          onClick={openDrawer}
          className="self-start inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold"
        >
          Connect wallet
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <AppStat
          label="Claimable now"
          value={formatId20Amount(total)}
          meta={
            query.isFetching
              ? "Loading…"
              : `Across ${rows.length} campaign${rows.length === 1 ? "" : "s"}`
          }
        />
        <AppStat
          label="Campaigns"
          value={String(rows.length)}
          meta="With shareOf > 0"
        />
        <AppStat
          label="Wallet"
          value={shortAddress(address!)}
          meta="Recipient for claim()"
        />
      </section>

      {query.isLoading ? (
        <Panel title="Ready to claim">
          <p className="m-0 px-5 py-8 text-sm text-mute">
            Scanning campaigns for your share…
          </p>
        </Panel>
      ) : rows.length === 0 ? (
        <EmptyState
          eyebrow="Claims"
          title="Nothing claimable"
          body="When a creator allocates yield to your address, it will show up here."
          actionHref="/app/discover"
          actionLabel="Discover campaigns"
        />
      ) : (
        <Panel title="Ready to claim">
          {rows.map((row) => {
            const title = campaignDisplayName({
              address: row.address,
              metaName: row.meta?.name,
            });
            const steps = [
              makeAddressWriteStep({
                key: `claim-${row.address}`,
                label: "Claim yield",
                displayLabelBtn: true,
                abi: campaignAbi as never,
                address: row.address,
                variables: {
                  functionName: "claim",
                  args: [address!],
                },
              }),
            ];
            return (
              <div
                key={row.address}
                className="grid grid-cols-1 sm:grid-cols-[1.4fr_0.7fr_0.8fr_auto] gap-3 sm:gap-4 items-center px-5 py-4 border-b border-forest/10 last:border-b-0"
              >
                <div className="min-w-0">
                  <Link
                    href={`/app/campaigns/${row.address}`}
                    className="m-0 text-sm font-bold text-forest hover:underline"
                  >
                    {title}
                  </Link>
                  <p className="m-0 mt-1 text-xs text-mute">
                    {row.marketLabel} · {shortAddress(row.address)}
                  </p>
                </div>
                <StatusPill status="Claimable" />
                <span className="font-mono text-xs text-mute">
                  {formatId20Amount(row.shareOf)}
                </span>
                <div className="flex flex-wrap gap-2">
                  <TransactionFlowButton steps={steps}>
                    Claim
                  </TransactionFlowButton>
                  <Link
                    href={`/app/campaigns/${row.address}`}
                    className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 text-[13px] font-semibold text-forest"
                  >
                    Open
                  </Link>
                </div>
              </div>
            );
          })}
        </Panel>
      )}
    </div>
  );
}
