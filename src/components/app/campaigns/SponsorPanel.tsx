"use client";

import { useMemo, useState } from "react";
import { useAccount, useReadContract } from "wagmi";
import { Panel } from "@/components/app/ui/Panel";
import { UsdAmount } from "@/components/app/ui/UsdAmount";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import {
  buildDonateSteps,
  buildSponsorDepositSteps,
  campaignAbi,
  donateAssetForMarketKey,
  earnWrapMarketForDonateAsset,
  erc20Abi,
  formatId20AmountExact,
  parseId20Amount,
  type CampaignDetail,
  type DepositAsset,
  type DonateAsset,
} from "@/lib/campaigns";
import { getMusdToken } from "@/lib/markets/musd";
import { useSpotPrices } from "@/lib/prices";
import {
  TransactionFlowButton,
  makeAddressWriteStep,
  type TxStep,
} from "@/lib/tx-flow";

export function fieldClass() {
  return "w-full min-h-11 px-4 rounded-xl border border-forest/12 bg-cream text-sm text-forest outline-none focus:border-forest/30";
}

export function SponsorPanel({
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
  const [donateAsset, setDonateAsset] = useState<DonateAsset>("Id20");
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
    donateAsset === "Id20"
      ? detail.id20Decimals
      : donateAsset === "MUSD"
        ? musd.decimals
        : (underlyingWrap?.decimals ?? 18);
  const donateBalance =
    donateAsset === "Id20"
      ? detail.viewerId20Balance
      : donateAsset === "MUSD"
        ? musdBalance
        : underlyingBalance;
  const parsedDonate = parseId20Amount(donateAmount, donateDecimals);
  const donateMarketKey = depositMarketKey;
  const donateAssetOk =
    donateAsset === "Id20" ||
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
        id20Symbol: detail.id20Symbol,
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
    detail.id20Symbol,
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
              Back this campaign with withdrawable principal and receive mPOS.
              Use wallet {detail.id20Symbol}, or fund with{" "}
              {nativeDonateAsset ?? "underlying"} (Aurove Earn wrap) or MUSD
              (swap). You keep 100% of principal; generated yield funds creator
              rewards.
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
              Boost this campaign’s creator pool with a direct Id20 donation.
              It raises unallocated yield for the brand to reward verified
              content. Transfer wallet {detail.id20Symbol} directly, or fund
              with {nativeDonateAsset ?? "underlying"} (Aurove Earn wrap) or
              MUSD (swap). Donations are not withdrawable.
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Donate asset">
              <button
                type="button"
                onClick={() => setDonateAsset("Id20")}
                className={[
                  "min-h-9 px-3 rounded-full text-[12px] font-semibold border",
                  donateAsset === "Id20"
                    ? "bg-sage/40 border-forest/20 text-forest-deep"
                    : "bg-white border-forest/12 text-mute hover:text-forest",
                ].join(" ")}
              >
                {detail.id20Symbol}
              </button>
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
                      Donate amount (
                      {donateAsset === "Id20" ? detail.id20Symbol : donateAsset})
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
                  {donateAsset === "Id20" ? (
                    <UsdAmount
                      amount={detail.viewerId20Balance}
                      decimals={detail.id20Decimals}
                      marketKey={detail.marketKey}
                      symbol={detail.id20Symbol}
                      layout="inline"
                    />
                  ) : donateAsset === "MUSD" ? (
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
                {donateAsset === "Id20" ? (
                  <p className="m-0 text-[11px] text-mute leading-relaxed">
                    Transfers {detail.id20Symbol} to the campaign (donation, not
                    a sponsor deposit).
                  </p>
                ) : donateAsset === "MUSD" ? (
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

