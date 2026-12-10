"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type Address,
  getAddress,
  isAddress,
} from "viem";
import {
  useAccount,
  useChainId,
  usePublicClient,
  useReadContract,
} from "wagmi";
import { AppStat } from "@/components/app/ui/AppStat";
import { EmptyState } from "@/components/app/ui/EmptyState";
import { Panel } from "@/components/app/ui/Panel";
import { StatusPill } from "@/components/app/ui/StatusPill";
import { UnverifiedBadge } from "@/components/app/ui/UnverifiedBadge";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import {
  buildDonateSteps,
  buildSponsorDepositSteps,
  campaignAbi,
  campaignDisplayName,
  campaignStatusFromFunds,
  donateAssetForMarketKey,
  earnWrapMarketForDonateAsset,
  erc20Abi,
  fetchCampaignDetail,
  formatId20AmountExact,
  formatRpcError,
  parseId20Amount,
  type CampaignDetail,
  type DepositAsset,
  type DonateAsset,
} from "@/lib/campaigns";
import { getMusdToken } from "@/lib/markets/musd";
import { getExplorerAddressUrl } from "@/lib/notifications/urls";
import { useSpotPrices } from "@/lib/prices";
import {
  TransactionFlowButton,
  makeAddressWriteStep,
  type TxStep,
} from "@/lib/tx-flow";
import { fetchCampaignMeta } from "@/lib/storage/client";
import { getAppChain } from "@/lib/web3/chains";
import { addressesMatch, shortAddress } from "@/lib/web3/format";
import { UsdAmount } from "@/components/app/ui/UsdAmount";
import { CampaignSideDrawer } from "./CampaignSideDrawer";
import { ContributionPanel } from "./ContributionPanel";
import { CreatorPanel } from "./CreatorPanel";
import { ProofThread } from "./ProofThread";

type Props = {
  address: Address | string;
  backHref?: string;
};

type CampaignDrawerId = "sponsor" | "creator" | "proofs";

function heroActionClass(active: boolean) {
  return [
    "flex w-full min-h-11 min-w-0 items-center justify-between gap-1.5 sm:gap-2",
    "rounded-2xl sm:rounded-full border px-3 sm:px-4 py-2.5 text-left transition-colors",
    active
      ? "border-forest bg-forest text-cream"
      : "border-forest/15 bg-cream-2 text-forest hover:border-forest/30",
  ].join(" ");
}

function HeroActionButton({
  label,
  hint,
  active,
  onClick,
  href,
}: {
  label: string;
  hint: string;
  active?: boolean;
  onClick?: () => void;
  /** When set, renders a link instead of a drawer toggle. */
  href?: string;
}) {
  const inner = (
    <>
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold truncate">{label}</span>
        <span
          className={[
            "block text-[11px] truncate",
            active ? "text-cream/75" : "text-mute",
          ].join(" ")}
        >
          {hint}
        </span>
      </span>
      <span className="shrink-0 text-sm opacity-70" aria-hidden>
        {href ? "↗" : active ? "×" : "→"}
      </span>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={heroActionClass(false)}>
        {inner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={Boolean(active)}
      className={heroActionClass(Boolean(active))}
    >
      {inner}
    </button>
  );
}

function RoleBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center min-h-7 px-2.5 rounded-full bg-sage/25 text-forest-deep text-[11px] font-bold">
      {label}
    </span>
  );
}

function fieldClass() {
  return "w-full min-h-11 px-4 rounded-xl border border-forest/12 bg-cream text-sm text-forest outline-none focus:border-forest/30";
}

function SponsorPanel({
  detail,
  onDone,
  embedded = false,
}: {
  detail: CampaignDetail;
  onDone: () => void;
  embedded?: boolean;
}) {
  const { address, isConnected } = useAccount();
  const { openDrawer } = useUserDrawer();
  const { data: prices } = useSpotPrices();
  const musd = getMusdToken();
  const nativeDonateAsset = donateAssetForMarketKey(detail.marketKey);
  const underlyingWrap =
    nativeDonateAsset != null
      ? earnWrapMarketForDonateAsset(nativeDonateAsset)
      : null;
  const [mode, setMode] = useState<"deposit" | "donate">("deposit");
  const [depositAmount, setDepositAmount] = useState("");
  const [depositAsset, setDepositAsset] = useState<DepositAsset>("Id20");
  const [donateAmount, setDonateAmount] = useState("");
  const [donateAsset, setDonateAsset] = useState<DonateAsset>(
    nativeDonateAsset ?? "MUSD",
  );
  const [withdrawAmounts, setWithdrawAmounts] = useState<Record<string, string>>(
    {},
  );

  const musdBalanceQuery = useReadContract({
    address: musd.address,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(address) },
  });
  const musdBalance = (musdBalanceQuery.data as bigint | undefined) ?? BigInt(0);

  const underlyingBalanceQuery = useReadContract({
    address: underlyingWrap?.underlying,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(address && underlyingWrap) },
  });
  const underlyingBalance =
    (underlyingBalanceQuery.data as bigint | undefined) ?? BigInt(0);

  const depositMarketKey =
    detail.marketKey === "avBTCm" || detail.marketKey === "avMEZOm"
      ? detail.marketKey
      : null;
  const depositAssetOk =
    depositAsset === "Id20" ||
    depositAsset === "MUSD" ||
    (nativeDonateAsset != null && depositAsset === nativeDonateAsset);
  const depositDecimals =
    depositAsset === "Id20"
      ? detail.id20Decimals
      : depositAsset === "MUSD"
        ? musd.decimals
        : (underlyingWrap?.decimals ?? 18);
  const depositBalance =
    depositAsset === "Id20"
      ? detail.viewerId20Balance
      : depositAsset === "MUSD"
        ? musdBalance
        : underlyingBalance;
  const parsedDeposit = parseId20Amount(depositAmount, depositDecimals);
  const depositValid =
    depositAssetOk &&
    depositMarketKey != null &&
    Boolean(address) &&
    parsedDeposit != null &&
    parsedDeposit > BigInt(0) &&
    parsedDeposit <= depositBalance;

  const donateDecimals =
    donateAsset === "MUSD"
      ? musd.decimals
      : (underlyingWrap?.decimals ?? 18);
  const donateBalance =
    donateAsset === "MUSD" ? musdBalance : underlyingBalance;
  const parsedDonate = parseId20Amount(donateAmount, donateDecimals);
  const donateMarketKey = depositMarketKey;
  const donateAssetOk =
    donateAsset === "MUSD" ||
    (nativeDonateAsset != null && donateAsset === nativeDonateAsset);
  const donateValid =
    donateAssetOk &&
    donateMarketKey != null &&
    Boolean(address) &&
    parsedDonate != null &&
    parsedDonate > BigInt(0) &&
    parsedDonate <= donateBalance;

  const depositSteps = useMemo((): TxStep[] => {
    if (!depositValid || !parsedDeposit || !depositMarketKey || !address) {
      return [];
    }
    try {
      return buildSponsorDepositSteps({
        asset: depositAsset,
        amount: parsedDeposit,
        account: address,
        campaign: detail.address,
        marketKey: depositMarketKey,
        id20Symbol: detail.id20Symbol,
        id20Allowance: detail.viewerId20Allowance,
      });
    } catch {
      return [];
    }
  }, [
    depositValid,
    parsedDeposit,
    depositMarketKey,
    depositAsset,
    address,
    detail.address,
    detail.id20Symbol,
    detail.viewerId20Allowance,
  ]);

  const donateSteps = useMemo((): TxStep[] => {
    if (!donateValid || !parsedDonate || !donateMarketKey || !address) return [];
    try {
      return buildDonateSteps({
        asset: donateAsset,
        amount: parsedDonate,
        account: address,
        campaign: detail.address,
        marketKey: donateMarketKey,
        prices,
      });
    } catch {
      return [];
    }
  }, [
    donateValid,
    parsedDonate,
    donateMarketKey,
    donateAsset,
    address,
    detail.address,
    prices,
  ]);

  const modeTab = (id: "deposit" | "donate", label: string) => {
    const active = mode === id;
    return (
      <button
        type="button"
        role="tab"
        aria-selected={active}
        onClick={() => setMode(id)}
        className={[
          "min-h-9 flex-1 rounded-full px-3 text-[12px] font-semibold transition-colors",
          active
            ? "bg-forest text-cream"
            : "bg-white text-forest border border-forest/12 hover:border-forest/25",
        ].join(" ")}
      >
        {label}
      </button>
    );
  };

  const body = (
      <div className="flex flex-col gap-4 px-5 py-4">
        <div className="flex gap-1" role="tablist" aria-label="Sponsor modes">
          {modeTab("deposit", "Deposit")}
          {modeTab("donate", "Donate")}
        </div>

        {mode === "deposit" ? (
          <>
            <p className="m-0 text-sm text-mute leading-relaxed">
              Deposit principal into this campaign and receive mPOS. Use wallet{" "}
              {detail.id20Symbol}, or fund with{" "}
              {nativeDonateAsset ?? "underlying"} (Aurove Earn wrap) or MUSD
              (swap). Principal stays withdrawable; yield can be allocated by
              the creator.
            </p>
            {!depositMarketKey ? (
              <p className="m-0 text-sm text-tan">
                This campaign has no recognized Id20 market for deposit.
              </p>
            ) : (
              <>
                <div
                  className="flex flex-wrap gap-2"
                  role="group"
                  aria-label="Deposit asset"
                >
                  <button
                    type="button"
                    onClick={() => setDepositAsset("Id20")}
                    className={[
                      "min-h-9 px-3 rounded-full text-[12px] font-semibold border",
                      depositAsset === "Id20"
                        ? "bg-sage/40 border-forest/20 text-forest-deep"
                        : "bg-white border-forest/12 text-mute hover:text-forest",
                    ].join(" ")}
                  >
                    {detail.id20Symbol}
                  </button>
                  {nativeDonateAsset ? (
                    <button
                      type="button"
                      onClick={() => setDepositAsset(nativeDonateAsset)}
                      className={[
                        "min-h-9 px-3 rounded-full text-[12px] font-semibold border",
                        depositAsset === nativeDonateAsset
                          ? "bg-sage/40 border-forest/20 text-forest-deep"
                          : "bg-white border-forest/12 text-mute hover:text-forest",
                      ].join(" ")}
                    >
                      {nativeDonateAsset}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setDepositAsset("MUSD")}
                    className={[
                      "min-h-9 px-3 rounded-full text-[12px] font-semibold border",
                      depositAsset === "MUSD"
                        ? "bg-sage/40 border-forest/20 text-forest-deep"
                        : "bg-white border-forest/12 text-mute hover:text-forest",
                    ].join(" ")}
                  >
                    MUSD
                  </button>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1.5 flex-1 min-w-[160px]">
                    <span className="mono-label text-tan">
                      Deposit amount (
                      {depositAsset === "Id20"
                        ? detail.id20Symbol
                        : depositAsset}
                      )
                    </span>
                    <input
                      inputMode="decimal"
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                      placeholder="0.0"
                      className={fieldClass()}
                    />
                  </label>
                  <button
                    type="button"
                    className="min-h-11 px-3 rounded-full border border-forest/12 text-xs font-semibold text-mute hover:text-forest"
                    onClick={() =>
                      setDepositAmount(
                        formatId20AmountExact(depositBalance, depositDecimals),
                      )
                    }
                  >
                    Max
                  </button>
                  {!isConnected ? (
                    <button
                      type="button"
                      onClick={openDrawer}
                      className="inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold"
                    >
                      Connect wallet
                    </button>
                  ) : (
                    <TransactionFlowButton
                      steps={depositSteps}
                      disabled={!depositValid || depositSteps.length === 0}
                      onComplete={() => {
                        setDepositAmount("");
                        void musdBalanceQuery.refetch();
                        void underlyingBalanceQuery.refetch();
                        onDone();
                      }}
                    >
                      Deposit
                    </TransactionFlowButton>
                  )}
                </div>
                <div className="flex flex-wrap items-baseline gap-2 font-mono text-xs text-mute">
                  <span>Wallet balance</span>
                  {depositAsset === "Id20" ? (
                    <UsdAmount
                      amount={detail.viewerId20Balance}
                      decimals={detail.id20Decimals}
                      marketKey={detail.marketKey}
                      symbol={detail.id20Symbol}
                      layout="inline"
                    />
                  ) : depositAsset === "MUSD" ? (
                    <UsdAmount
                      amount={musdBalance}
                      decimals={musd.decimals}
                      marketKey="MUSD"
                      symbol="MUSD"
                      layout="inline"
                    />
                  ) : (
                    <UsdAmount
                      amount={underlyingBalance}
                      decimals={depositDecimals}
                      marketKey={
                        depositAsset === "BTC"
                          ? "avBTCm"
                          : depositAsset === "MEZO"
                            ? "avMEZOm"
                            : null
                      }
                      symbol={depositAsset}
                      layout="inline"
                    />
                  )}
                </div>
                {depositAsset === "Id20" ? (
                  <p className="m-0 text-[11px] text-mute leading-relaxed">
                    Approves and deposits {detail.id20Symbol} for an mPOS
                    position.
                  </p>
                ) : depositAsset === "MUSD" ? (
                  <p className="m-0 text-[11px] text-mute leading-relaxed">
                    Swaps MUSD → {detail.id20Symbol} on Mezo CL, then deposits
                    for mPOS (pool quote · 1% slippage).
                  </p>
                ) : (
                  <p className="m-0 text-[11px] text-mute leading-relaxed">
                    Deposits {depositAsset} into Aurove Earn, wraps to{" "}
                    {detail.id20Symbol}, then deposits for mPOS.
                  </p>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <p className="m-0 text-sm text-mute leading-relaxed">
              Donate into this campaign as unsolicited Id20 — it raises
              unallocated yield for the creator to allocate.{" "}
              {nativeDonateAsset ?? "Underlying"} deposits into Aurove Earn,
              wraps to {detail.id20Symbol}, then transfers to the campaign.
              MUSD swaps straight into the campaign. Donations are not
              withdrawable.
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Donate asset">
              {nativeDonateAsset ? (
                <button
                  type="button"
                  onClick={() => setDonateAsset(nativeDonateAsset)}
                  className={[
                    "min-h-9 px-3 rounded-full text-[12px] font-semibold border",
                    donateAsset === nativeDonateAsset
                      ? "bg-sage/40 border-forest/20 text-forest-deep"
                      : "bg-white border-forest/12 text-mute hover:text-forest",
                  ].join(" ")}
                >
                  {nativeDonateAsset}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setDonateAsset("MUSD")}
                className={[
                  "min-h-9 px-3 rounded-full text-[12px] font-semibold border",
                  donateAsset === "MUSD"
                    ? "bg-sage/40 border-forest/20 text-forest-deep"
                    : "bg-white border-forest/12 text-mute hover:text-forest",
                ].join(" ")}
              >
                MUSD
              </button>
            </div>
            {!donateMarketKey ? (
              <p className="m-0 text-sm text-mute">
                This campaign has no recognized Id20 market for donate.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1.5 flex-1 min-w-[160px]">
                    <span className="mono-label text-tan">
                      Donate amount ({donateAsset})
                    </span>
                    <input
                      inputMode="decimal"
                      value={donateAmount}
                      onChange={(e) => setDonateAmount(e.target.value)}
                      placeholder="0.0"
                      className={fieldClass()}
                    />
                  </label>
                  <button
                    type="button"
                    className="min-h-11 px-3 rounded-full border border-forest/12 text-xs font-semibold text-mute hover:text-forest"
                    onClick={() =>
                      setDonateAmount(
                        formatId20AmountExact(donateBalance, donateDecimals),
                      )
                    }
                  >
                    Max
                  </button>
                  {!isConnected ? (
                    <button
                      type="button"
                      onClick={openDrawer}
                      className="inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold"
                    >
                      Connect wallet
                    </button>
                  ) : (
                    <TransactionFlowButton
                      steps={donateSteps}
                      disabled={!donateValid || donateSteps.length === 0}
                      onComplete={() => {
                        setDonateAmount("");
                        void musdBalanceQuery.refetch();
                        void underlyingBalanceQuery.refetch();
                        onDone();
                      }}
                    >
                      Donate
                    </TransactionFlowButton>
                  )}
                </div>
                <div className="flex flex-wrap items-baseline gap-2 font-mono text-xs text-mute">
                  <span>Wallet balance</span>
                  {donateAsset === "MUSD" ? (
                    <UsdAmount
                      amount={musdBalance}
                      decimals={musd.decimals}
                      marketKey="MUSD"
                      symbol="MUSD"
                      layout="inline"
                    />
                  ) : (
                    <UsdAmount
                      amount={underlyingBalance}
                      decimals={donateDecimals}
                      marketKey={
                        donateAsset === "BTC"
                          ? "avBTCm"
                          : donateAsset === "MEZO"
                            ? "avMEZOm"
                            : null
                      }
                      symbol={donateAsset}
                      layout="inline"
                    />
                  )}
                </div>
                {donateAsset === "MUSD" ? (
                  <p className="m-0 text-[11px] text-mute leading-relaxed">
                    Swaps MUSD → {detail.id20Symbol} on Mezo CL with the campaign
                    as recipient (pool quote · 1% slippage).
                  </p>
                ) : (
                  <p className="m-0 text-[11px] text-mute leading-relaxed">
                    Deposits {donateAsset} into Aurove Earn, wraps to{" "}
                    {detail.id20Symbol}, then transfers it to the campaign
                    (donation, not a sponsor deposit).
                  </p>
                )}
              </>
            )}
          </>
        )}

        <div className="border-t border-forest/10 pt-4">
          <p className="mono-label text-tan m-0 mb-3">Your positions</p>
          {detail.viewerPositions.length === 0 ? (
            <p className="m-0 text-sm text-mute">No open positions yet.</p>
          ) : (
            <ul className="m-0 p-0 list-none flex flex-col gap-3">
              {detail.viewerPositions.map((pos) => {
                const key = pos.tokenId.toString();
                const raw = withdrawAmounts[key] ?? "";
                const parsed = parseId20Amount(raw, detail.id20Decimals);
                const valid =
                  parsed != null &&
                  parsed > BigInt(0) &&
                  parsed <= pos.amount;
                const steps: TxStep[] = [
                  makeAddressWriteStep({
                    key: `withdraw-${key}`,
                    label: `Withdraw #${key}`,
                    displayLabelBtn: true,
                    abi: campaignAbi as never,
                    address: detail.address,
                    variables: {
                      functionName: "withdraw",
                      args: [pos.tokenId, parsed ?? BigInt(0)],
                    },
                  }),
                ];
                return (
                  <li
                    key={key}
                    className="rounded-xl border border-forest/10 bg-cream/50 p-3 flex flex-col gap-2"
                  >
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="font-semibold text-forest">
                        Position #{key}
                      </span>
                      <UsdAmount
                        amount={pos.amount}
                        decimals={detail.id20Decimals}
                        marketKey={detail.marketKey}
                        symbol={detail.id20Symbol}
                        layout="inline"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2 items-center">
                      <input
                        inputMode="decimal"
                        value={raw}
                        onChange={(e) =>
                          setWithdrawAmounts((prev) => ({
                            ...prev,
                            [key]: e.target.value,
                          }))
                        }
                        placeholder="Withdraw amount"
                        className={fieldClass()}
                      />
                      <button
                        type="button"
                        className="min-h-11 px-3 rounded-full border border-forest/12 text-xs font-semibold text-mute hover:text-forest"
                        onClick={() =>
                          setWithdrawAmounts((prev) => ({
                            ...prev,
                            [key]: formatId20AmountExact(
                              pos.amount,
                              detail.id20Decimals,
                            ),
                          }))
                        }
                      >
                        Max
                      </button>
                      <TransactionFlowButton
                        steps={steps}
                        disabled={!isConnected || !valid || !address}
                        onComplete={() => {
                          setWithdrawAmounts((prev) => ({ ...prev, [key]: "" }));
                          onDone();
                        }}
                      >
                        Withdraw
                      </TransactionFlowButton>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
  );

  if (embedded) return body;
  return <Panel title="Sponsor">{body}</Panel>;
}


export function CampaignView({
  address: addressInput,
  backHref = "/app/campaigns",
}: Props) {
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { address: viewer } = useAccount();
  const queryClient = useQueryClient();
  const appChain = getAppChain();
  const [drawer, setDrawer] = useState<CampaignDrawerId | null>(null);

  const toggleDrawer = (id: CampaignDrawerId) => {
    setDrawer((prev) => (prev === id ? null : id));
  };

  const campaignAddress = isAddress(addressInput)
    ? getAddress(addressInput)
    : null;

  const queryKey = [
    "campaign-view",
    chainId,
    campaignAddress,
    viewer ?? "anon",
  ] as const;

  const query = useQuery({
    queryKey,
    enabled: Boolean(campaignAddress && publicClient),
    queryFn: async () => {
      if (!campaignAddress || !publicClient) {
        throw new Error("Missing campaign or client");
      }
      return fetchCampaignDetail(
        publicClient,
        chainId,
        campaignAddress,
        viewer,
      );
    },
    staleTime: 10_000,
    refetchOnWindowFocus: true,
  });

  const metaQuery = useQuery({
    queryKey: ["campaign-meta", chainId, campaignAddress],
    enabled: Boolean(campaignAddress),
    queryFn: async () => {
      if (!campaignAddress) return null;
      return fetchCampaignMeta(campaignAddress, chainId);
    },
    staleTime: 15_000,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["campaign-view"] });
    void queryClient.invalidateQueries({ queryKey: ["campaign-meta"] });
    void queryClient.invalidateQueries({ queryKey: ["campaign-proofs"] });
    void queryClient.invalidateQueries({ queryKey: ["campaigns-created-by"] });
    void queryClient.invalidateQueries({ queryKey: ["campaigns-sponsored-by"] });
    void queryClient.invalidateQueries({ queryKey: ["campaigns-discover"] });
    void queryClient.invalidateQueries({ queryKey: ["campaigns-claims"] });
  };

  if (!campaignAddress) {
    return (
      <EmptyState
        eyebrow="Campaign"
        title="Invalid address"
        body="Campaign links must use a contract address."
        actionHref={backHref}
        actionLabel="Back"
      />
    );
  }

  if (query.isLoading) {
    return (
      <p className="m-0 text-sm text-mute">Loading campaign from chain…</p>
    );
  }

  if (query.isError || !query.data) {
    return (
      <EmptyState
        eyebrow="Read failed"
        title="Could not load campaign"
        body={
          query.error
            ? formatRpcError(query.error)
            : "This address may not be a Campaign clone on the current network."
        }
        actionHref={backHref}
        actionLabel="Back"
      />
    );
  }

  const detail = query.data;
  const storedMeta = metaQuery.data?.campaign;
  const title = campaignDisplayName({
    address: detail.address,
    metaName: storedMeta?.name ?? detail.meta?.name,
  });
  const description =
    storedMeta?.description?.trim() ||
    detail.meta?.description?.trim() ||
    `Sponsors deposit ${detail.id20Symbol} or donate BTC/MEZO (Earn-wrap) / MUSD (swap) as Id20 into the campaign; creator allocates unallocated yield; contributors claim Id20 (optional MUSD cash-out) and submit weekly proofs.`;
  const status = campaignStatusFromFunds(detail.totalPrincipal);
  const explorer = getExplorerAddressUrl(chainId, detail.address);
  const isCreator = addressesMatch(viewer, detail.creator);
  const isSponsor = detail.viewerPositions.length > 0;
  const isContributor = detail.viewerShareOf > BigInt(0);

  const drawerTitle =
    drawer === "sponsor"
      ? "Sponsor"
      : drawer === "creator"
        ? "Creator"
        : drawer === "proofs"
          ? "Weekly proofs"
          : "";

  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-2xl border border-forest/10 bg-white p-5 sm:p-6">
        <div className="flex flex-col md:flex-row gap-5 md:gap-6 md:items-start">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <StatusPill status={status} />
              <UnverifiedBadge />
              {isCreator ? <RoleBadge label="You · creator" /> : null}
              {isSponsor ? <RoleBadge label="You · sponsor" /> : null}
              {isContributor ? <RoleBadge label="You · claimable" /> : null}
              <span className="font-mono text-xs text-mute">
                {detail.maxRecipients} seats · {detail.marketLabel}
              </span>
            </div>
            <h2 className="m-0 text-[28px] font-bold tracking-tight text-forest break-words">
              {title}
            </h2>
            <p className="m-0 mt-2 max-w-prose text-sm leading-relaxed text-mute break-words [overflow-wrap:anywhere]">
              {description}
            </p>
            <dl className="m-0 mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono text-mute">
              <div>
                <dt className="inline text-tan">Campaign </dt>
                <dd className="inline m-0">
                  {shortAddress(detail.address)}
                  {explorer ? (
                    <>
                      {" · "}
                      <a
                        href={explorer}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-forest hover:underline"
                      >
                        Explorer ↗
                      </a>
                    </>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt className="inline text-tan">Creator </dt>
                <dd className="inline m-0">
                  {shortAddress(detail.creator)}
                  <span className="text-mute">
                    {" "}
                    · campaign creator ≠ endorsed project identity
                  </span>
                </dd>
              </div>
              <div>
                <dt className="inline text-tan">Id20 </dt>
                <dd className="inline m-0">{shortAddress(detail.id20)}</dd>
              </div>
              <div>
                <dt className="inline text-tan">Gauge </dt>
                <dd className="inline m-0">{shortAddress(detail.gauge)}</dd>
              </div>
              <div>
                <dt className="inline text-tan">Network </dt>
                <dd className="inline m-0">{appChain.name}</dd>
              </div>
            </dl>
            <div className="mt-5">
              <Link
                href={backHref}
                className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/20 bg-white text-[13px] font-semibold text-forest hover:border-forest/35"
              >
                ← Back
              </Link>
            </div>
          </div>

          {/* 2×2 grid on small screens; stacked column on md+ */}
          <div
            className="grid grid-cols-2 gap-2 w-full md:flex md:flex-col md:w-[220px] shrink-0"
            role="toolbar"
            aria-label="Campaign actions"
          >
            <HeroActionButton
              label="Sponsor"
              hint="Deposit · donate · withdraw"
              active={drawer === "sponsor"}
              onClick={() => toggleDrawer("sponsor")}
            />
            <HeroActionButton
              label="Creator"
              hint="Allocate yield"
              active={drawer === "creator"}
              onClick={() => toggleDrawer("creator")}
            />
            <HeroActionButton
              label="Claim"
              hint="Cash out to MUSD"
              href="/app/claims"
            />
            <HeroActionButton
              label="Proofs"
              hint="Weekly contributions"
              active={drawer === "proofs"}
              onClick={() => toggleDrawer("proofs")}
            />
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <AppStat
          label="Principal"
          value={
            <UsdAmount
              amount={detail.totalPrincipal}
              decimals={detail.id20Decimals}
              marketKey={detail.marketKey}
              symbol={detail.id20Symbol}
              layout="stat"
            />
          }
          meta="Sponsors · USD"
        />
        <AppStat
          label="Unallocated yield"
          value={
            <UsdAmount
              amount={detail.unallocatedYield}
              decimals={detail.id20Decimals}
              marketKey={detail.marketKey}
              symbol={detail.id20Symbol}
              layout="stat"
            />
          }
          meta="Ready to allocate"
        />
        <AppStat
          label="Allocated"
          value={
            <UsdAmount
              amount={detail.allocatedYield}
              decimals={detail.id20Decimals}
              marketKey={detail.marketKey}
              symbol={detail.id20Symbol}
              layout="stat"
            />
          }
          meta="Awaiting claims"
        />
        <AppStat
          label="Accrued yield"
          value={
            <UsdAmount
              amount={detail.accruedYield}
              decimals={detail.id20Decimals}
              marketKey={detail.marketKey}
              symbol={detail.id20Symbol}
              layout="stat"
            />
          }
          meta="Balance above principal"
        />
      </section>

      <ProofThread
        campaign={detail.address}
        onSubmitClick={() => setDrawer("proofs")}
      />

      <CampaignSideDrawer
        open={drawer != null}
        title={drawerTitle}
        onClose={() => setDrawer(null)}
        tabs={[
          { id: "sponsor", label: "Sponsor" },
          { id: "creator", label: "Creator" },
          { id: "proofs", label: "Proofs" },
        ]}
        activeTabId={drawer ?? undefined}
        onTabChange={(id) => setDrawer(id as CampaignDrawerId)}
      >
        {drawer === "sponsor" ? (
          <SponsorPanel detail={detail} onDone={refresh} embedded />
        ) : null}
        {drawer === "creator" ? (
          <CreatorPanel detail={detail} onDone={refresh} embedded />
        ) : null}
        {drawer === "proofs" ? (
          <ContributionPanel campaign={detail.address} embedded />
        ) : null}
      </CampaignSideDrawer>
    </div>
  );
}
