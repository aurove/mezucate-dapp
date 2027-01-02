"use client";

import { getBlockchainISOString, getBlockchainTimeMs } from "@/lib/web3/blockchain-time";
import { useBlockchainTimeMs } from "@/lib/web3/useBlockchainTime";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount, usePublicClient, useSignMessage, useWalletClient } from "wagmi";
import type { Hex } from "viem";
import { AppStat } from "@/components/app/ui/AppStat";
import { EmptyState } from "@/components/app/ui/EmptyState";
import { formatId20Amount } from "@/lib/campaigns/format";
import { currentEpoch } from "@/lib/epochs";
import { ensureGrowthActivityIndexed } from "@/lib/index";
import {
  buildGrowthDashboardMessage,
  buildGrowthReferralCodeMessage,
  GROWTH_READ_SIGNATURE_MAX_AGE_MS,
} from "@/lib/storage/wallet-auth";
import { getAppChain } from "@/lib/web3/chains";
import { shortAddress } from "@/lib/web3/format";
import { useUserDrawer } from "../UserDrawerContext";
import { GrowthCreatorPanel } from "./GrowthCreatorPanel";
import { GrowthFundPanel } from "./GrowthFundPanel";
import { GrowthLeaderboard } from "./GrowthLeaderboard";

type DashboardAuth = {
  address: `0x${string}`;
  at: string;
  message: string;
  signature: Hex;
};

/** Refresh the signed proof a minute before server max-age. */
const DASHBOARD_AUTH_REFRESH_MS = GROWTH_READ_SIGNATURE_MAX_AGE_MS - 60_000;

const DASHBOARD_AUTH_STORAGE_PREFIX = "mz:growth-dashboard-auth:";

function dashboardAuthStorageKey(
  chainId: number,
  address: string,
): string {
  return `${DASHBOARD_AUTH_STORAGE_PREFIX}${chainId}:${address.toLowerCase()}`;
}

function isDashboardAuthFresh(at: string, nowMs: number): boolean {
  const age = nowMs - Date.parse(at);
  return Number.isFinite(age) && age >= -60_000 && age < DASHBOARD_AUTH_REFRESH_MS;
}

function readStoredDashboardAuth(
  chainId: number,
  address: string,
  nowMs: number,
): DashboardAuth | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(
      dashboardAuthStorageKey(chainId, address),
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DashboardAuth;
    if (
      !parsed?.address ||
      !parsed.at ||
      !parsed.message ||
      !parsed.signature
    ) {
      return null;
    }
    if (parsed.address.toLowerCase() !== address.toLowerCase()) return null;
    if (!isDashboardAuthFresh(parsed.at, nowMs)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredDashboardAuth(chainId: number, auth: DashboardAuth) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      dashboardAuthStorageKey(chainId, auth.address),
      JSON.stringify(auth),
    );
  } catch {
    // Ignore quota / private-mode failures; in-memory ref still works.
  }
}

function clearStoredDashboardAuth(chainId: number, address: string) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(dashboardAuthStorageKey(chainId, address));
  } catch {
    // ignore
  }
}

type DashboardResponse = {
  configured: boolean;
  campaign: {
    id: string;
    chainId: number;
    campaignAddress: `0x${string}`;
    creatorWallet: `0x${string}`;
    marketKey: string;
    name: string;
    status: string;
  } | null;
  epoch: number;
  epochWindow?: string;
  eligibility?: {
    eligible: boolean;
    reason: string;
    level: number | null;
    levelName: string | null;
    percentile: number | null;
    lifetimeScore: string | null;
    canEarnRewards: boolean;
    reflinkPercentile: number;
    rewardPercentile: number;
    gatesEnforced?: boolean;
    gateMinUsers?: number;
    scoredUsers?: number;
  };
  referralCode?: { code: string; url: string } | null;
  successfulReferrals?: number;
  referralActivity?: string;
  estimatedShareBps?: number;
  referrals?: Array<{
    referred: `0x${string}`;
    mezomClaimed: string;
    status: string;
    attributedAt: string;
  }>;
  error?: string;
};

function eligibilityCopy(
  eligibility: DashboardResponse["eligibility"] | undefined,
): string {
  switch (eligibility?.reason) {
    case "ok": {
      const level = eligibility.levelName ?? "ranked";
      const pct =
        eligibility.percentile != null ? `${eligibility.percentile}th` : "—";
      const earn = eligibility.canEarnRewards
        ? "Your referrals count toward the reward pool."
        : `Reach the ${eligibility.rewardPercentile}th percentile (Professional+) for reward attribution.`;
      const early =
        eligibility.gatesEnforced === false
          ? ` Level gates stay off until more than ${eligibility.gateMinUsers ?? 100} wallets are scored.`
          : "";
      return `You are ${level} (${pct} percentile). You can share a referral link. ${earn}${early}`;
    }
    case "no_activity":
      return "Receive an avMEZOm campaign allocation (creator rewards) to build an activity score and unlock a referral link.";
    case "below_reflink_level": {
      const level = eligibility.levelName ?? "Novice";
      const pct =
        eligibility.percentile != null ? `${eligibility.percentile}th` : "—";
      return `You are ${level} (${pct} percentile). Reach the ${eligibility.reflinkPercentile}th percentile (Amateur+) to generate a referral link.`;
    }
    case "campaign_inactive":
      return "Growth campaign is not active yet.";
    case "storage_offline":
      return "Campaign storage is offline.";
    default:
      return "Connect a wallet to check your activity level.";
  }
}

export function GrowthDashboard() {
  const chain = getAppChain();
  const { address, isConnected } = useAccount();
  const { openDrawer } = useUserDrawer();
  const publicClient = usePublicClient({ chainId: chain.id });
  const { data: walletClient } = useWalletClient({ chainId: chain.id });
  const { signMessageAsync } = useSignMessage();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const dashboardAuthRef = useRef<DashboardAuth | null>(null);

  useEffect(() => {
    dashboardAuthRef.current = null;
  }, [address, chain.id]);

  const ensureDashboardAuth = useCallback(async (): Promise<DashboardAuth> => {
    if (!address) {
      throw new Error("Connect a wallet to load the Growth dashboard");
    }
    const nowMs = await getBlockchainTimeMs();
    const cached =
      dashboardAuthRef.current &&
      dashboardAuthRef.current.address.toLowerCase() === address.toLowerCase() &&
      isDashboardAuthFresh(dashboardAuthRef.current.at, nowMs)
        ? dashboardAuthRef.current
        : readStoredDashboardAuth(chain.id, address, nowMs);
    if (cached) {
      dashboardAuthRef.current = cached;
      return cached;
    }
    const at = new Date(nowMs).toISOString();
    const message = buildGrowthDashboardMessage({
      chainId: chain.id,
      wallet: address,
      at,
    });
    const signature = await signMessageAsync({ message });
    const auth: DashboardAuth = {
      address,
      at,
      message,
      signature,
    };
    dashboardAuthRef.current = auth;
    writeStoredDashboardAuth(chain.id, auth);
    return auth;
  }, [address, chain.id, signMessageAsync]);

  const dashboardQuery = useQuery({
    queryKey: ["growth-dashboard", chain.id, address],
    enabled: Boolean(address),
    staleTime: 15_000,
    placeholderData: (previous) => previous,
    queryFn: async (): Promise<DashboardResponse> => {
      if (publicClient) {
        void ensureGrowthActivityIndexed({
          publicClient,
          chainId: chain.id,
        }).catch(() => {});
      }
      const auth = await ensureDashboardAuth();
      const res = await fetch("/api/growth/dashboard", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          chainId: chain.id,
          address: auth.address,
          at: auth.at,
          message: auth.message,
          signature: auth.signature,
        }),
      });
      const json = (await res.json()) as DashboardResponse;
      if (!res.ok) {
        if (res.status === 401) {
          dashboardAuthRef.current = null;
          clearStoredDashboardAuth(chain.id, auth.address);
        }
        throw new Error(json.error || "Failed to load dashboard");
      }
      return json;
    },
  });

  const createCode = useCallback(async () => {
    if (!address || !walletClient) {
      openDrawer();
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const at = await getBlockchainISOString();
      const message = buildGrowthReferralCodeMessage({
        chainId: chain.id,
        wallet: address,
        at,
      });
      const signature = await signMessageAsync({ message });
      const res = await fetch("/api/growth/code", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chainId: chain.id,
          address,
          at,
          message,
          signature,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Failed to create code");
      await queryClient.invalidateQueries({ queryKey: ["growth-dashboard"] });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Failed to create referral code",
      );
    } finally {
      setBusy(false);
    }
  }, [
    address,
    chain.id,
    openDrawer,
    queryClient,
    signMessageAsync,
    walletClient,
  ]);

  const copyLink = useCallback(async () => {
    const url = dashboardQuery.data?.referralCode?.url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setActionError("Could not copy link");
    }
  }, [dashboardQuery.data?.referralCode?.url]);

  const blockchainTime = useBlockchainTimeMs();
  const epochLabel = useMemo(() => {
    const epoch =
      dashboardQuery.data?.epoch ??
      (blockchainTime == null
        ? null
        : currentEpoch(Math.floor(blockchainTime / 1000)));
    return epoch == null ? "…" : `#${epoch}`;
  }, [dashboardQuery.data?.epoch, blockchainTime]);

  if (!isConnected || !address) {
    return (
      <div className="flex flex-col gap-5">
        <EmptyState
          title="Connect to join the Growth Campaign"
          body="Activity levels unlock referral links (Amateur+) and reward attribution (Professional+). Rewards track yield allocations to people you bring into Mezucate."
        />
        <button
          type="button"
          onClick={openDrawer}
          className="inline-flex self-start items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold"
        >
          Connect wallet
        </button>
        <GrowthLeaderboard />
      </div>
    );
  }

  if (dashboardQuery.isLoading && !dashboardQuery.data) {
    return (
      <div className="flex flex-col gap-5">
        <div className="rounded-2xl border border-dashed border-forest/15 bg-white/60 p-8 text-sm text-mute">
          Loading Growth Campaign…
        </div>
        <GrowthLeaderboard />
      </div>
    );
  }

  if (dashboardQuery.isError) {
    return (
      <div className="flex flex-col gap-5">
        <EmptyState
          title="Could not load Growth Campaign"
          body={
            dashboardQuery.error instanceof Error
              ? dashboardQuery.error.message
              : "Try again in a moment."
          }
        />
        <GrowthLeaderboard />
      </div>
    );
  }

  const data = dashboardQuery.data;
  if (!data?.configured) {
    return (
      <div className="flex flex-col gap-5">
        <EmptyState
          title="Campaign storage offline"
          body="Set DATABASE_URL to enable the Growth Campaign referral registry."
        />
        <GrowthLeaderboard />
      </div>
    );
  }

  if (!data.campaign) {
    return (
      <div className="flex flex-col gap-5">
        <EmptyState
          title="Growth Campaign not configured"
          body="Deploy with `node scripts/deploy-growth-campaign.mjs --exec`, or set MEZUCATE_GROWTH_CAMPAIGN to an avMEZOm campaign address (creator is taken from the campaign)."
        />
        <GrowthLeaderboard />
      </div>
    );
  }

  const eligible = data.eligibility?.eligible === true;
  const activityDisplay = formatId20Amount(
    BigInt(data.referralActivity ?? "0"),
    18,
  );
  const sharePct = ((data.estimatedShareBps ?? 0) / 100).toFixed(2);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mono-label text-tan m-0 mb-1">Special campaign</p>
          <h1 className="m-0 text-2xl font-bold tracking-tight text-forest">
            {data.campaign.name}
          </h1>
          <p className="m-0 mt-1 text-sm text-mute">
            Activity-based referrals · avMEZOm allocations · epoch {epochLabel}
          </p>
        </div>
        <span className="inline-flex items-center self-start min-h-7 px-2.5 rounded-full text-[11px] font-bold bg-sage/30 text-forest-deep">
          {data.campaign.status === "active" ? "Active" : data.campaign.status}
        </span>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        <AppStat
          label="Your level"
          value={data.eligibility?.levelName ?? "—"}
          meta={
            data.eligibility?.percentile != null
              ? `${data.eligibility.percentile}th percentile`
              : "No scored activity yet"
          }
        />
        <AppStat
          label="Successful referrals"
          value={data.successfulReferrals ?? 0}
          meta="Attributed new users"
        />
        <AppStat
          label="Referral activity"
          value={activityDisplay}
          meta="Weighted avMEZOm allocations this epoch"
        />
        <AppStat
          label="Estimated share"
          value={`${sharePct}%`}
          meta="Of epoch referral pool"
        />
        <AppStat
          label="Current epoch"
          value={epochLabel}
          meta={data.epochWindow ?? "RewardsBook week"}
        />
      </div>

      <GrowthFundPanel campaignAddress={data.campaign.campaignAddress} />

      <GrowthCreatorPanel
        campaignAddress={data.campaign.campaignAddress}
        creatorWallet={data.campaign.creatorWallet}
      />

      <section className="rounded-2xl border border-forest/10 bg-white p-5 sm:p-6">
        <h2 className="m-0 mb-1 text-lg font-bold text-forest">Your referral link</h2>
        <p className="m-0 mb-4 text-sm text-mute leading-relaxed">
          {eligibilityCopy(data.eligibility)}
        </p>

        {eligible && data.referralCode ? (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-2">
              <span className="mono-label text-tan">Referral URL</span>
              <input
                readOnly
                value={data.referralCode.url}
                className="min-h-12 px-3.5 rounded-xl border border-forest/12 bg-cream font-mono text-xs text-forest"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void copyLink()}
                className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold"
              >
                {copied ? "Copied" : "Copy link"}
              </button>
              <span className="inline-flex items-center text-sm text-mute">
                Code {data.referralCode.code}
              </span>
            </div>
          </div>
        ) : eligible ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void createCode()}
            className="inline-flex items-center justify-center min-h-11 px-4 rounded-full bg-forest text-cream text-[13px] font-semibold disabled:opacity-60"
          >
            {busy ? "Creating…" : "Get referral link"}
          </button>
        ) : null}

        {actionError ? (
          <p className="m-0 mt-3 text-sm text-red-700 break-words">{actionError}</p>
        ) : null}
      </section>

      <section className="rounded-2xl border border-forest/10 bg-white p-5 sm:p-6 overflow-x-auto">
        <h2 className="m-0 mb-1 text-lg font-bold text-forest">Referral activity</h2>
        <p className="m-0 mb-4 text-sm text-mute">
          Donation-adjusted avMEZOm allocations to your referrals in the current
          epoch. Reward-pool credit applies when you are Professional or Master.
        </p>
        {(data.referrals?.length ?? 0) === 0 ? (
          <p className="m-0 text-sm text-mute">No referrals attributed yet.</p>
        ) : (
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead>
              <tr className="border-b border-forest/10 text-mute">
                <th className="py-2 pr-3 font-semibold">Referred user</th>
                <th className="py-2 pr-3 font-semibold">avMEZOm claimed</th>
                <th className="py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.referrals!.map((row) => (
                <tr key={row.referred} className="border-b border-forest/5">
                  <td className="py-3 pr-3 font-mono text-xs text-forest">
                    {shortAddress(row.referred)}
                  </td>
                  <td className="py-3 pr-3 text-forest">
                    {formatId20Amount(BigInt(row.mezomClaimed), 18)}
                  </td>
                  <td className="py-3">
                    <span
                      className={[
                        "inline-flex items-center min-h-7 px-2.5 rounded-full text-[11px] font-bold",
                        row.status === "Verified"
                          ? "bg-sage/30 text-forest-deep"
                          : "bg-tan/30 text-forest-deep",
                      ].join(" ")}
                    >
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <GrowthLeaderboard />

      <p className="m-0 text-xs text-mute">
        Special campaign {shortAddress(data.campaign.campaignAddress)} · market{" "}
        {data.campaign.marketKey} · hidden from Explore and campaign lists
      </p>
    </div>
  );
}
