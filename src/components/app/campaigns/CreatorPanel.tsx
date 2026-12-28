"use client";

import { useBlockchainTimeMs } from "@/lib/web3/useBlockchainTime";

import { useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getAddress, type Address, type Hex } from "viem";
import { useAccount, useChainId, usePublicClient, useWalletClient } from "wagmi";
import { Panel } from "@/components/app/ui/Panel";
import { UsdAmount } from "@/components/app/ui/UsdAmount";
import {
  CLAIM_MULTICALL_BATCH_SIZE,
  campaignAbi,
  campaignSupportsMerkle,
  chunkClaimCampaigns,
  encodeCampaignSettleMerkleCall,
  legacyCampaignAbi,
  formatId20Amount,
  multicall3Abi,
  type CampaignDetail,
} from "@/lib/campaigns";
import {
  allocationProofEpoch,
  currentEpoch,
  formatEpochWindow,
} from "@/lib/epochs";
import {
  MERKLE_MAX_SEATS,
  buildRewardTree,
  type BuiltRewardTree,
} from "@/lib/merkle";
import {
  fetchContributionProofs,
  persistMerkleRound,
  type ContributionProofDto,
} from "@/lib/storage/client";
import {
  TransactionFlowButton,
  makeAddressWriteStep,
  type TxStep,
} from "@/lib/tx-flow";
import { MULTICALL3_ADDRESS } from "@/lib/web3/chains";
import { addressesMatch, shortAddress } from "@/lib/web3/format";

type Step = 1 | 2 | 3;

type AllocationPick = {
  contributor: Address;
  title: string;
  proofId: string;
  pct: number;
};

function stepLabel(step: Step): string {
  if (step === 1) return "Select";
  if (step === 2) return "Split";
  return "Submit";
}

function redistributePercents(
  picks: AllocationPick[],
  changedIndex: number,
  nextPct: number,
): AllocationPick[] {
  if (picks.length === 0) return picks;
  if (picks.length === 1) {
    return [{ ...picks[0], pct: 100 }];
  }

  const clamped = Math.max(0, Math.min(100, Math.round(nextPct)));
  const others = picks
    .map((p, i) => ({ p, i }))
    .filter(({ i }) => i !== changedIndex);
  const othersSum = others.reduce((s, { p }) => s + p.pct, 0);
  const remaining = 100 - clamped;

  if (others.length === 0) {
    return picks.map((p, i) =>
      i === changedIndex ? { ...p, pct: 100 } : p,
    );
  }

  if (othersSum <= 0) {
    const even = Math.floor(remaining / others.length);
    let dust = remaining - even * others.length;
    return picks.map((p, i) => {
      if (i === changedIndex) return { ...p, pct: clamped };
      const add = even + (dust > 0 ? 1 : 0);
      if (dust > 0) dust -= 1;
      return { ...p, pct: add };
    });
  }

  let assigned = 0;
  const next = picks.map((p, i) => {
    if (i === changedIndex) return { ...p, pct: clamped };
    return p;
  });

  for (let k = 0; k < others.length; k++) {
    const { i } = others[k];
    const isLast = k === others.length - 1;
    const share = isLast
      ? remaining - assigned
      : Math.floor((remaining * picks[i].pct) / othersSum);
    assigned += share;
    next[i] = { ...next[i], pct: Math.max(0, share) };
  }

  return next;
}

function equalSplit(picks: AllocationPick[]): AllocationPick[] {
  if (picks.length === 0) return picks;
  const base = Math.floor(100 / picks.length);
  let dust = 100 - base * picks.length;
  return picks.map((p) => {
    const pct = base + (dust > 0 ? 1 : 0);
    if (dust > 0) dust -= 1;
    return { ...p, pct };
  });
}

/** Convert % split to on-chain amounts; index 0 amount is unused (gets remainder). */
function amountsFromPercents(
  picks: AllocationPick[],
  unallocated: bigint,
): bigint[] {
  if (picks.length === 0) return [];
  if (picks.length === 1) return [BigInt(0)];

  const amounts = picks.map(() => BigInt(0));
  let distributed = BigInt(0);
  for (let i = 1; i < picks.length; i++) {
    const pct = BigInt(Math.max(0, Math.min(100, picks[i].pct)));
    const share = (unallocated * pct) / BigInt(100);
    amounts[i] = share;
    distributed += share;
  }
  // amounts[0] unused on-chain; leftover = unallocated - distributed goes to index 0
  void distributed;
  return amounts;
}

/** Absolute leaf amounts for Merkle (index 0 gets remainder / dust). */
function merkleAmountsFromPercents(
  picks: AllocationPick[],
  unallocated: bigint,
): bigint[] {
  if (picks.length === 0) return [];
  if (picks.length === 1) return [unallocated];

  const amounts = picks.map(() => BigInt(0));
  let distributed = BigInt(0);
  for (let i = 1; i < picks.length; i++) {
    const pct = BigInt(Math.max(0, Math.min(100, picks[i].pct)));
    const share = (unallocated * pct) / BigInt(100);
    amounts[i] = share;
    distributed += share;
  }
  const leftover = unallocated - distributed;
  amounts[0] = leftover > BigInt(0) ? leftover : BigInt(0);
  return amounts;
}

function pctSum(picks: AllocationPick[]): number {
  return picks.reduce((s, p) => s + p.pct, 0);
}

export function CreatorPanel({
  detail,
  onDone,
  embedded = false,
}: {
  detail: CampaignDetail;
  onDone: () => void;
  embedded?: boolean;
}) {
  const { address } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient({ chainId });
  const { data: walletClient } = useWalletClient({ chainId });
  const isCreator = addressesMatch(address, detail.creator);
  const blockchainTime = useBlockchainTimeMs();
  const liveEpoch =
    blockchainTime == null
      ? null
      : currentEpoch(Math.floor(blockchainTime / 1000));
  /** Proofs from last week — rewarded in the current week. */
  const rewardEpoch =
    blockchainTime == null
      ? null
      : allocationProofEpoch(Math.floor(blockchainTime / 1000));

  const [step, setStep] = useState<Step>(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [picks, setPicks] = useState<AllocationPick[]>([]);
  const [persistError, setPersistError] = useState<string | null>(null);
  const [pendingPersist, setPendingPersist] = useState<{
    roundId: string;
    epoch: number | null;
    tree: BuiltRewardTree;
    txHash: Hex | null;
  } | null>(null);
  const [persistRetrying, setPersistRetrying] = useState(false);

  const proofsQuery = useQuery({
    queryKey: [
      "campaign-proofs",
      chainId,
      detail.address,
      rewardEpoch,
      "allocate",
    ],
    enabled: rewardEpoch != null,
    queryFn: () =>
      fetchContributionProofs(detail.address, chainId, rewardEpoch!),
    staleTime: 10_000,
  });

  const epochProofs = proofsQuery.data?.proofs ?? [];

  const merkleCapabilityQuery = useQuery({
    queryKey: ["campaign-merkle-capable", chainId, detail.address],
    enabled: Boolean(publicClient),
    queryFn: async () => {
      if (!publicClient) return false;
      return campaignSupportsMerkle(publicClient, detail.address);
    },
    staleTime: 60_000,
  });
  const merkleCapable = merkleCapabilityQuery.data === true;
  const seatCap = merkleCapable ? MERKLE_MAX_SEATS : detail.maxRecipients;

  const merkleRoundsQuery = useQuery({
    queryKey: ["campaign-merkle-rounds", chainId, detail.address],
    enabled: Boolean(publicClient && merkleCapable),
    queryFn: async () => {
      if (!publicClient) return [];
      const count = (await publicClient.readContract({
        address: detail.address,
        abi: campaignAbi,
        functionName: "merkleRoundCount",
      })) as bigint;
      const rounds: Array<{
        roundId: number;
        total: bigint;
        claimed: bigint;
        active: boolean;
      }> = [];
      const n = Number(count);
      for (let roundId = 0; roundId < n; roundId++) {
        const row = (await publicClient.readContract({
          address: detail.address,
          abi: campaignAbi,
          functionName: "merkleRounds",
          args: [BigInt(roundId)],
        })) as readonly [Hex, bigint, bigint, boolean];
        rounds.push({
          roundId,
          total: row[1],
          claimed: row[2],
          active: row[3],
        });
      }
      return rounds;
    },
    staleTime: 5_000,
  });
  const reclaimableRounds = (merkleRoundsQuery.data ?? []).filter(
    (round) => round.active && round.total > round.claimed,
  );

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

  const canContinueSelect =
    selectedIds.length >= 1 &&
    selectedIds.length <= seatCap &&
    detail.unallocatedYield > BigInt(0);

  const splitValid =
    picks.length >= 1 &&
    picks.length <= seatCap &&
    pctSum(picks) === 100 &&
    picks.every((p) => p.pct >= 0);

  const amounts = useMemo(
    () => amountsFromPercents(picks, detail.unallocatedYield),
    [picks, detail.unallocatedYield],
  );

  const merkleAmounts = useMemo(
    () => merkleAmountsFromPercents(picks, detail.unallocatedYield),
    [picks, detail.unallocatedYield],
  );

  const merkleTree = useMemo(() => {
    if (!merkleCapable || !splitValid || picks.length === 0) return null;
    if (detail.unallocatedYield === BigInt(0)) return null;
    try {
      return buildRewardTree(
        picks.map((p, i) => ({
          account: p.contributor,
          amount: merkleAmounts[i] ?? BigInt(0),
        })),
        { maxSeats: MERKLE_MAX_SEATS },
      );
    } catch {
      return null;
    }
  }, [detail.unallocatedYield, merkleAmounts, merkleCapable, picks, splitValid]);

  const allocateSteps = useMemo((): TxStep[] => {
    if (!splitValid || picks.length === 0) return [];
    if (merkleCapable) {
      if (!merkleTree || !publicClient) return [];
      const leafChunks = chunkClaimCampaigns(
        merkleTree.leaves,
        CLAIM_MULTICALL_BATCH_SIZE,
      );
      const settleSteps = leafChunks.map((chunk, i) =>
        makeAddressWriteStep({
          key: `settle-merkle-batch-${i}`,
          label:
            leafChunks.length > 1
              ? `Settle rewards batch ${i + 1}/${leafChunks.length}`
              : `Settle ${chunk.length} recipient${chunk.length === 1 ? "" : "s"}`,
          displayLabelBtn: true,
          abi: multicall3Abi as never,
          address: MULTICALL3_ADDRESS,
          variables: async () => {
            const roundCount = (await publicClient.readContract({
              address: detail.address,
              abi: campaignAbi,
              functionName: "merkleRoundCount",
            })) as bigint;
            const roundId = roundCount - BigInt(1);
            return {
              functionName: "aggregate3",
              args: [
                chunk.map((leaf) =>
                  encodeCampaignSettleMerkleCall({
                    campaign: detail.address,
                    roundId,
                    index: BigInt(leaf.index),
                    account: getAddress(leaf.account),
                    amount: BigInt(leaf.amount),
                    proof: leaf.proof,
                  }),
                ),
              ],
            };
          },
        }),
      );
      return [
        makeAddressWriteStep({
          key: "publish-merkle",
          label: "Publish Merkle round",
          displayLabelBtn: true,
          abi: campaignAbi as never,
          address: detail.address,
          variables: {
            functionName: "publishMerkleRound",
            args: [merkleTree.root as Hex, BigInt(merkleTree.total)],
          },
        }),
        {
          type: "custom",
          key: "persist-merkle-proofs",
          label: "Save Merkle proofs",
          displayLabelBtn: true,
          run: async (ctx) => {
            if (!walletClient || !address || !merkleTree) {
              throw new Error("Connect the creator wallet to save Merkle proofs");
            }
            const roundCount = (await ctx.publicClient.readContract({
              address: detail.address,
              abi: campaignAbi,
              functionName: "merkleRoundCount",
            })) as bigint;
            const roundId = (roundCount - BigInt(1)).toString();
            await persistMerkleRound({
              walletClient,
              account: address,
              chainId,
              campaign: detail.address,
              roundId,
              epoch: rewardEpoch,
              root: merkleTree.root,
              total: merkleTree.total,
              txHash: null,
              treeDump: merkleTree.treeDump,
              leaves: merkleTree.leaves,
            });
            return { skipped: false };
          },
        },
        ...settleSteps,
      ];
    }
    const recipients = picks.map((p) => p.contributor);
    return [
      makeAddressWriteStep({
        key: "allocate",
        label: "Allocate rewards",
        displayLabelBtn: true,
        abi: legacyCampaignAbi as never,
        address: detail.address,
        variables: {
          functionName: "allocateRewards",
          args: [recipients, amounts],
        },
      }),
    ];
  }, [
    amounts,
    detail.address,
    merkleCapable,
    merkleTree,
    picks,
    publicClient,
    rewardEpoch,
    splitValid,
    walletClient,
    address,
    chainId,
  ]);

  const toggleProof = (proof: ContributionProofDto) => {
    setSelectedIds((prev) => {
      const on = prev.includes(proof.id);
      if (on) return prev.filter((id) => id !== proof.id);
      if (prev.length >= seatCap) return prev;
      return [...prev, proof.id];
    });
  };

  const goToSplit = () => {
    const ordered = selectedIds
      .map((id) => epochProofs.find((p) => p.id === id))
      .filter((p): p is ContributionProofDto => p != null)
      .map((p) => ({
        contributor: getAddress(p.contributor),
        title: p.title,
        proofId: p.id,
        pct: 0,
      }));
    setPicks(equalSplit(ordered));
    setStep(2);
  };

  const resetFlow = () => {
    setStep(1);
    setSelectedIds([]);
    setPicks([]);
  };

  const previewShare = (index: number): bigint => {
    if (picks.length === 0) return BigInt(0);
    if (merkleCapable) return merkleAmounts[index] ?? BigInt(0);
    if (index === 0) {
      let others = BigInt(0);
      for (let i = 1; i < amounts.length; i++) others += amounts[i] ?? BigInt(0);
      const leftover = detail.unallocatedYield - others;
      return leftover > BigInt(0) ? leftover : BigInt(0);
    }
    return amounts[index] ?? BigInt(0);
  };

  const body = (
    <div className="flex flex-col gap-4 px-5 py-4">
      <p className="m-0 text-sm text-mute leading-relaxed">
        {merkleCapable
          ? "Publish a Merkle reward round for last week’s verified creators (proofs from week N are rewarded in week N+1), then settle leaves so each recipient’s withdrawable balance accumulates. Winner seats are capped when building the tree. Index 0 receives leftover after the other percentage shares."
          : "Reward last week’s verified creators from unallocated yield (proofs from week N are rewarded in week N+1). Brands allocate when they choose. Index 0 receives any leftover after the other percentage shares."}
      </p>

      <div className="flex flex-wrap gap-2 items-center">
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

      {persistError ? (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-xs font-semibold text-forest" role="alert">
            {persistError}
          </p>
          {pendingPersist && walletClient && address ? (
            <button
              type="button"
              disabled={persistRetrying}
              onClick={async () => {
                setPersistRetrying(true);
                try {
                  await persistMerkleRound({
                    walletClient,
                    account: address,
                    chainId,
                    campaign: detail.address,
                    roundId: pendingPersist.roundId,
                    epoch: pendingPersist.epoch,
                    root: pendingPersist.tree.root,
                    total: pendingPersist.tree.total,
                    txHash: pendingPersist.txHash,
                    treeDump: pendingPersist.tree.treeDump,
                    leaves: pendingPersist.tree.leaves,
                  });
                  setPersistError(null);
                  setPendingPersist(null);
                  resetFlow();
                  onDone();
                } catch (error) {
                  setPersistError(
                    error instanceof Error
                      ? error.message
                      : "Could not save Merkle proofs. Recipients need this store to claim.",
                  );
                } finally {
                  setPersistRetrying(false);
                }
              }}
              className="self-start inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 text-[13px] font-semibold text-forest"
            >
              {persistRetrying ? "Saving proofs…" : "Retry saving Merkle proofs"}
            </button>
          ) : null}
        </div>
      ) : null}

      {merkleCapable && isCreator && reclaimableRounds.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-xs text-mute">
            Reclaim unsettled Merkle remainder to return reserved yield to
            unallocated surplus. Remaining proofs for that round stop settling.
            Amounts already credited to recipients stay withdrawable.
          </p>
          {reclaimableRounds.map((round) => (
            <TransactionFlowButton
              key={`reclaim-${round.roundId}`}
              steps={[
                makeAddressWriteStep({
                  key: `reclaim-merkle-${round.roundId}`,
                  label: `Reclaim Merkle round ${round.roundId}`,
                  displayLabelBtn: true,
                  abi: campaignAbi as never,
                  address: detail.address,
                  variables: {
                    functionName: "reclaimMerkleRemainder",
                    args: [BigInt(round.roundId)],
                  },
                }),
              ]}
              onComplete={onDone}
            >
              Reclaim round {round.roundId} remainder
            </TransactionFlowButton>
          ))}
        </div>
      ) : null}

      {!isCreator ? (
        <p className="m-0 text-xs font-semibold text-mute">
          Connect as {shortAddress(detail.creator)} to allocate.
        </p>
      ) : (
        <>
          <nav
            className="flex flex-wrap gap-1.5"
            aria-label="Allocation steps"
          >
            {([1, 2, 3] as Step[]).map((s) => {
              const active = step === s;
              const done = step > s;
              return (
                <button
                  key={s}
                  type="button"
                  disabled={s === 2 && selectedIds.length === 0}
                  onClick={() => {
                    if (s === 1) setStep(1);
                    else if (s === 2 && selectedIds.length > 0) {
                      if (picks.length === 0) goToSplit();
                      else setStep(2);
                    } else if (s === 3 && splitValid) setStep(3);
                  }}
                  className={[
                    "inline-flex items-center min-h-9 px-3 rounded-full text-xs font-semibold border transition-colors",
                    active
                      ? "bg-forest text-cream border-transparent"
                      : done
                        ? "bg-sage/25 text-forest border-sage/40"
                        : "bg-white text-mute border-forest/12",
                  ].join(" ")}
                >
                  {s}. {stepLabel(s)}
                </button>
              );
            })}
          </nav>

          <p className="m-0 font-mono text-[11px] text-mute">
            {rewardEpoch != null ? (
              <>
                Rewarding proof week {rewardEpoch} ·{" "}
                {formatEpochWindow(rewardEpoch)} (submitted last week · live
                week {liveEpoch})
              </>
            ) : (
              <>{liveEpoch == null ? "Loading blockchain time…" : `No prior proof week yet · live week ${liveEpoch}`}</>
            )}{" "}
            · max {seatCap} per {merkleCapable ? "Merkle round" : "allocation"}
          </p>

          {step === 1 ? (
            <div className="flex flex-col gap-3">
              <p className="m-0 text-sm text-mute">
                Select verified creators to reward from last week’s content proofs.
              </p>
              {rewardEpoch == null ? (
                <p className="m-0 text-sm text-mute">
                  Allocation opens after the first proof week completes.
                </p>
              ) : proofsQuery.isLoading ? (
                <p className="m-0 text-sm text-mute">Loading submissions…</p>
              ) : !proofsQuery.data?.configured ? (
                <p className="m-0 text-xs font-semibold text-tan">
                  Storage offline — proofs unavailable for selection.
                </p>
              ) : epochProofs.length === 0 ? (
                <p className="m-0 text-sm text-mute">
                  No proofs were submitted in proof week {rewardEpoch}.
                </p>
              ) : (
                <ul className="m-0 p-0 list-none flex flex-col gap-2 max-h-[40vh] overflow-y-auto">
                  {epochProofs.map((proof) => {
                    const checked = selectedIds.includes(proof.id);
                    const disabled =
                      !checked && selectedIds.length >= seatCap;
                    return (
                      <li key={proof.id}>
                        <label
                          className={[
                            "flex gap-3 items-start rounded-2xl border px-3 py-3 cursor-pointer transition-colors",
                            checked
                              ? "border-forest bg-sage/20"
                              : "border-forest/10 bg-cream/40 hover:border-forest/25",
                            disabled ? "opacity-50 cursor-not-allowed" : "",
                          ].join(" ")}
                        >
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggleProof(proof)}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-bold text-forest break-words">
                              {proof.title}
                            </span>
                            <span className="block mt-0.5 font-mono text-[11px] text-mute">
                              {shortAddress(proof.contributor)}
                            </span>
                            {proof.summary ? (
                              <span className="block mt-1 text-xs text-mute break-words">
                                {proof.summary}
                              </span>
                            ) : null}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canContinueSelect}
                  onClick={goToSplit}
                  className="inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep disabled:opacity-50 disabled:pointer-events-none"
                >
                  Continue · set percentages
                </button>
                {detail.unallocatedYield === BigInt(0) ? (
                  <span className="self-center text-xs font-semibold text-tan">
                    Pull gauge rewards or wait for yield first.
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="flex flex-col gap-4">
              <p className="m-0 text-sm text-mute">
                Drag sliders so shares total 100%. The first recipient gets
                on-chain leftover (including rounding dust).
              </p>
              <div className="flex flex-col gap-4">
                {picks.map((pick, i) => (
                  <div
                    key={pick.proofId}
                    className="rounded-2xl border border-forest/10 bg-cream/40 px-3 py-3"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <p className="m-0 text-sm font-bold text-forest truncate">
                          {pick.title}
                        </p>
                        <p className="m-0 mt-0.5 font-mono text-[11px] text-mute">
                          {shortAddress(pick.contributor)}
                          {i === 0 ? " · remainder recipient" : ""}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-semibold text-forest">
                        {pick.pct}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={pick.pct}
                      onChange={(e) =>
                        setPicks((prev) =>
                          redistributePercents(
                            prev,
                            i,
                            Number(e.target.value),
                          ),
                        )
                      }
                      className="w-full mt-3 accent-[var(--color-forest,#243C35)]"
                      aria-label={`Allocation percent for ${pick.title}`}
                    />
                    <div className="mt-2">
                      <UsdAmount
                        amount={previewShare(i)}
                        decimals={detail.id20Decimals}
                        marketKey={detail.marketKey}
                        symbol={detail.id20Symbol}
                        layout="inline"
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p
                className={[
                  "m-0 font-mono text-xs",
                  pctSum(picks) === 100 ? "text-mute" : "text-tan font-semibold",
                ].join(" ")}
              >
                Total {pctSum(picks)}%
                {pctSum(picks) === 100 ? "" : " — must equal 100%"}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 text-[13px] font-semibold text-forest"
                >
                  <ArrowLeft className="size-3.5 mr-1.5" aria-hidden />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setPicks((prev) => equalSplit(prev))}
                  className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 text-[13px] font-semibold text-forest"
                >
                  Equal split
                </button>
                <button
                  type="button"
                  disabled={!splitValid}
                  onClick={() => setStep(3)}
                  className="inline-flex items-center justify-center min-h-11 px-5 rounded-full bg-forest text-cream text-[13px] font-semibold hover:bg-forest-deep disabled:opacity-50 disabled:pointer-events-none"
                >
                  Review & submit
                </button>
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="flex flex-col gap-4">
              <p className="m-0 text-sm text-mute">
                {merkleCapable
                  ? "Confirm publishing a Merkle round that reserves all unallocated yield for the selected submitters. Recipients claim with a Merkle proof."
                  : "Confirm allocation of all unallocated yield to the selected submitters."}
              </p>
              <ul className="m-0 p-0 list-none flex flex-col gap-2">
                {picks.map((pick, i) => (
                  <li
                    key={pick.proofId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-forest/10 px-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="m-0 text-sm font-bold text-forest">
                        {pick.title}
                      </p>
                      <p className="m-0 mt-0.5 font-mono text-[11px] text-mute">
                        {shortAddress(pick.contributor)} · {pick.pct}%
                        {i === 0 ? " + dust" : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <UsdAmount
                        amount={previewShare(i)}
                        decimals={detail.id20Decimals}
                        marketKey={detail.marketKey}
                        symbol={detail.id20Symbol}
                        layout="stack"
                      />
                      <p className="m-0 mt-1 font-mono text-[11px] text-mute">
                        {formatId20Amount(
                          previewShare(i),
                          detail.id20Decimals,
                        )}{" "}
                        {detail.id20Symbol}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center justify-center min-h-11 px-4 rounded-full border border-forest/15 text-[13px] font-semibold text-forest"
                >
                  <ArrowLeft className="size-3.5 mr-1.5" aria-hidden />
                  Back
                </button>
                <TransactionFlowButton
                  steps={allocateSteps}
                  disabled={
                    !splitValid ||
                    detail.unallocatedYield === BigInt(0) ||
                    (merkleCapable && !merkleTree)
                  }
                  onComplete={async (results) => {
                    const proofsSaved = results.some(
                      (result) =>
                        result.key === "persist-merkle-proofs" && !result.skipped,
                    );
                    if (
                      merkleCapable &&
                      merkleTree &&
                      walletClient &&
                      address &&
                      publicClient &&
                      !proofsSaved
                    ) {
                      let roundId = "";
                      let txHash: Hex | null = null;
                      try {
                        const roundCount = (await publicClient.readContract({
                          address: detail.address,
                          abi: campaignAbi,
                          functionName: "merkleRoundCount",
                        })) as bigint;
                        roundId = (roundCount - BigInt(1)).toString();
                        txHash = results.find((r) => r.hash)?.hash ?? null;
                        await persistMerkleRound({
                          walletClient,
                          account: address,
                          chainId,
                          campaign: detail.address,
                          roundId,
                          epoch: rewardEpoch,
                          root: merkleTree.root,
                          total: merkleTree.total,
                          txHash,
                          treeDump: merkleTree.treeDump,
                          leaves: merkleTree.leaves,
                        });
                        setPersistError(null);
                        setPendingPersist(null);
                      } catch (error) {
                        setPendingPersist({
                          roundId,
                          epoch: rewardEpoch,
                          tree: merkleTree,
                          txHash,
                        });
                        setPersistError(
                          error instanceof Error
                            ? error.message
                            : "Merkle round published, but proofs were not saved. Retry persist so recipients can claim.",
                        );
                        onDone();
                        return;
                      }
                    }
                    resetFlow();
                    onDone();
                  }}
                >
                  {merkleCapable
                    ? "Publish and settle rewards"
                    : "Allocate unallocated yield"}
                </TransactionFlowButton>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  if (embedded) return body;
  return <Panel title="Brand">{body}</Panel>;
}
