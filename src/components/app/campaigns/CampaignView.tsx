"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type Address,
  getAddress,
  isAddress,
  maxUint256,
} from "viem";
import { useAccount, useChainId, usePublicClient } from "wagmi";
import { AppStat } from "@/components/app/ui/AppStat";
import { EmptyState } from "@/components/app/ui/EmptyState";
import { Panel } from "@/components/app/ui/Panel";
import { StatusPill } from "@/components/app/ui/StatusPill";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import {
  campaignAbi,
  campaignDisplayName,
  campaignStatusFromFunds,
  erc20Abi,
  fetchCampaignDetail,
  formatId20Amount,
  formatRpcError,
  parseId20Amount,
  type CampaignDetail,
} from "@/lib/campaigns";
import { getExplorerAddressUrl, getExplorerTxUrl } from "@/lib/notifications/urls";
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

type Props = {
  address: Address | string;
  backHref?: string;
};

type CampaignDrawerId = "sponsor" | "creator" | "proofs";

function heroActionClass(active: boolean) {
  return [
    "flex min-h-11 min-w-0 flex-1 md:flex-none md:w-full items-center justify-between gap-2",
    "rounded-full border px-4 py-2.5 text-left transition-colors",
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
  const [depositAmount, setDepositAmount] = useState("");
  const [withdrawAmounts, setWithdrawAmounts] = useState<Record<string, string>>(
    {},
  );

  const parsedDeposit = parseId20Amount(
    depositAmount,
    detail.id20Decimals,
  );
  const depositValid =
    parsedDeposit != null &&
    parsedDeposit > BigInt(0) &&
    parsedDeposit <= detail.viewerId20Balance;

  const depositSteps = useMemo((): TxStep[] => {
    if (!parsedDeposit || parsedDeposit <= BigInt(0)) return [];
    const needsApprove = detail.viewerId20Allowance < parsedDeposit;
    return [
      makeAddressWriteStep({
        key: "approve-id20",
        label: `Approve ${detail.id20Symbol}`,
        displayLabelBtn: true,
        abi: erc20Abi as never,
        address: detail.id20,
        shouldSkip: async () => !needsApprove,
        variables: {
          functionName: "approve",
          args: [detail.address, maxUint256],
        },
      }),
      makeAddressWriteStep({
        key: "deposit",
        label: "Deposit principal",
        displayLabelBtn: true,
        abi: campaignAbi as never,
        address: detail.address,
        variables: {
          functionName: "deposit",
          args: [parsedDeposit],
        },
      }),
    ];
  }, [detail, parsedDeposit]);

  const body = (
      <div className="flex flex-col gap-4 px-5 py-4">
        <p className="m-0 text-sm text-mute leading-relaxed">
          Deposit {detail.id20Symbol} principal into this campaign. Principal
          stays withdrawable; yield can be allocated by the creator.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1.5 flex-1 min-w-[160px]">
            <span className="mono-label text-tan">Deposit amount</span>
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
                formatId20Amount(
                  detail.viewerId20Balance,
                  detail.id20Decimals,
                  8,
                ).replace(/,/g, ""),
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
              disabled={!depositValid}
              onComplete={() => {
                setDepositAmount("");
                onDone();
              }}
            >
              Deposit
            </TransactionFlowButton>
          )}
        </div>
        <div className="flex flex-wrap items-baseline gap-2 font-mono text-xs text-mute">
          <span>Wallet balance</span>
          <UsdAmount
            amount={detail.viewerId20Balance}
            decimals={detail.id20Decimals}
            marketKey={detail.marketKey}
            symbol={detail.id20Symbol}
            layout="inline"
          />
        </div>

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
                            [key]: formatId20Amount(
                              pos.amount,
                              detail.id20Decimals,
                              8,
                            ).replace(/,/g, ""),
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

function CreatorPanel({
  detail,
  onDone,
  embedded = false,
}: {
  detail: CampaignDetail;
  onDone: () => void;
  embedded?: boolean;
}) {
  const { address } = useAccount();
  const isCreator = addressesMatch(address, detail.creator);
  const [rows, setRows] = useState([{ recipient: "", amount: "" }]);

  const parsedRows = rows.map((row) => ({
    recipient: row.recipient.trim(),
    amount: parseId20Amount(row.amount, detail.id20Decimals),
  }));

  const recipientsValid =
    parsedRows.length > 0 &&
    parsedRows.length <= detail.maxRecipients &&
    parsedRows.every(
      (r) => isAddress(r.recipient) && r.amount != null && r.amount >= BigInt(0),
    ) &&
    // At least one positive amount among indices 1..n-1 OR single recipient
    (parsedRows.length === 1 ||
      parsedRows.slice(1).some((r) => (r.amount ?? BigInt(0)) > BigInt(0)) ||
      detail.unallocatedYield > BigInt(0));

  const allocateSteps = useMemo((): TxStep[] => {
    if (!recipientsValid) return [];
    const recipients = parsedRows.map((r) => getAddress(r.recipient));
    const amounts = parsedRows.map((r) => r.amount ?? BigInt(0));
    return [
      makeAddressWriteStep({
        key: "allocate",
        label: "Allocate rewards",
        displayLabelBtn: true,
        abi: campaignAbi as never,
        address: detail.address,
        variables: {
          functionName: "allocateRewards",
          args: [recipients, amounts],
        },
      }),
    ];
  }, [detail.address, parsedRows, recipientsValid]);

  const gaugeSteps: TxStep[] = [
    makeAddressWriteStep({
      key: "claim-gauge",
      label: "Pull gauge rewards",
      displayLabelBtn: true,
      abi: campaignAbi as never,
      address: detail.address,
      variables: { functionName: "claimGaugeRewards", args: [] },
    }),
  ];

  const body = (
      <div className="flex flex-col gap-4 px-5 py-4">
        <p className="m-0 text-sm text-mute leading-relaxed">
          Only the campaign creator can allocate unallocated yield. Index 0
          receives the remainder; amounts for later recipients are caps.
        </p>
        <div className="flex flex-wrap gap-2">
          <TransactionFlowButton
            steps={gaugeSteps}
            disabled={!address}
            onComplete={onDone}
          >
            Pull gauge rewards
          </TransactionFlowButton>
          <span className="self-center flex flex-wrap items-baseline gap-1.5 font-mono text-xs text-mute">
            <span>Unallocated</span>
            <UsdAmount
              amount={detail.unallocatedYield}
              decimals={detail.id20Decimals}
              marketKey={detail.marketKey}
              symbol={detail.id20Symbol}
              layout="inline"
            />
          </span>
        </div>

        {!isCreator ? (
          <p className="m-0 text-xs font-semibold text-mute">
            Connect as {shortAddress(detail.creator)} to allocate.
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              {rows.map((row, i) => (
                <div key={i} className="grid grid-cols-1 sm:grid-cols-[1.2fr_0.8fr_auto] gap-2">
                  <input
                    value={row.recipient}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r, j) =>
                          j === i ? { ...r, recipient: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder={
                      i === 0
                        ? "Recipient 0 (gets remainder)"
                        : `Recipient ${i}`
                    }
                    className={fieldClass()}
                  />
                  <input
                    inputMode="decimal"
                    value={row.amount}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r, j) =>
                          j === i ? { ...r, amount: e.target.value } : r,
                        ),
                      )
                    }
                    placeholder={i === 0 ? "Amount (unused)" : "Amount"}
                    className={fieldClass()}
                  />
                  <button
                    type="button"
                    disabled={rows.length <= 1}
                    onClick={() =>
                      setRows((prev) => prev.filter((_, j) => j !== i))
                    }
                    className="min-h-11 px-3 rounded-full border border-forest/12 text-xs font-semibold text-mute hover:text-forest disabled:opacity-40"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={rows.length >= detail.maxRecipients}
                onClick={() =>
                  setRows((prev) => [...prev, { recipient: "", amount: "" }])
                }
                className="min-h-11 px-4 rounded-full border border-forest/12 text-[13px] font-semibold text-forest hover:border-forest/30 disabled:opacity-40"
              >
                Add recipient
              </button>
              <TransactionFlowButton
                steps={allocateSteps}
                disabled={
                  !recipientsValid || detail.unallocatedYield === BigInt(0)
                }
                onComplete={() => {
                  setRows([{ recipient: "", amount: "" }]);
                  onDone();
                }}
              >
                Allocate all unallocated
              </TransactionFlowButton>
            </div>
          </>
        )}
      </div>
  );

  if (embedded) return body;
  return <Panel title="Creator">{body}</Panel>;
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
    `Sponsors deposit ${detail.id20Symbol}; creator allocates unallocated yield; contributors claim their share and submit weekly proofs.`;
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
                <dd className="inline m-0">{shortAddress(detail.creator)}</dd>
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

          {/* Inline on small screens; stacked column on md+ */}
          <div
            className="flex flex-row flex-wrap md:flex-col gap-2 w-full md:w-[220px] shrink-0"
            role="toolbar"
            aria-label="Campaign actions"
          >
            <HeroActionButton
              label="Sponsor"
              hint="Deposit / withdraw"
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
              hint="Contributor yield"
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

      <Panel title="Recent allocations">
        {detail.recentAllocations.length === 0 ? (
          <p className="m-0 px-5 py-6 text-sm text-mute">
            No YieldAllocated events yet.
          </p>
        ) : (
          <ul className="m-0 p-0 list-none">
            {detail.recentAllocations.map((ev, i) => {
              const txUrl = ev.transactionHash
                ? getExplorerTxUrl(chainId, ev.transactionHash)
                : null;
              return (
                <li
                  key={`${ev.transactionHash ?? "x"}-${i}`}
                  className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr_0.6fr] gap-2 items-center px-5 py-3 border-b border-forest/10 last:border-b-0"
                >
                  <span className="font-mono text-xs text-mute">
                    {shortAddress(ev.recipient)}
                  </span>
                  <UsdAmount
                    amount={ev.amount}
                    decimals={detail.id20Decimals}
                    marketKey={detail.marketKey}
                    symbol={detail.id20Symbol}
                    layout="inline"
                  />
                  {txUrl ? (
                    <a
                      href={txUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-forest hover:underline"
                    >
                      Tx ↗
                    </a>
                  ) : (
                    <span className="font-mono text-xs text-mute">—</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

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
