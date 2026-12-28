"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getAddress } from "viem";
import { useAccount, useChainId, usePublicClient } from "wagmi";
import { AppStat } from "@/components/app/ui/AppStat";
import {
  ContractsUnavailable,
  contractsDeployedOn,
} from "@/components/app/ui/ContractsUnavailable";
import { EmptyState } from "@/components/app/ui/EmptyState";
import { Panel } from "@/components/app/ui/Panel";
import { StatusPill } from "@/components/app/ui/StatusPill";
import { useUserDrawer } from "@/components/app/UserDrawerContext";
import { UsdAmount, UsdTotal } from "@/components/app/ui/UsdAmount";
import {
  CLAIM_MULTICALL_BATCH_SIZE,
  buildCashOutToMusdSteps,
  campaignDisplayName,
  cashOutMarketSummary,
  chunkClaimCampaigns,
  encodeCampaignClaimCall,
  encodeCampaignClaimRewardsCall,
  encodeCampaignSettleMerkleCall,
  fetchCampaignsWithShareFor,
  multicall3Abi,
} from "@/lib/campaigns";
import { CASH_OUT_SLIPPAGE_BPS } from "@/lib/markets/clSwap";
import { sumAmountUsd, useSpotPrices } from "@/lib/prices";
import {
  TransactionFlowButton,
  makeAddressWriteStep,
  type TxStep,
} from "@/lib/tx-flow";
import { getAppChain, MULTICALL3_ADDRESS } from "@/lib/web3/chains";
import { shortAddress } from "@/lib/web3/format";

export function ClaimsList() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { openDrawer } = useUserDrawer();
  const queryClient = useQueryClient();
  const pricesQuery = useSpotPrices();
  const appChain = getAppChain();
  const contractsReady = contractsDeployedOn(appChain.id);
  const [cashOutRunning, setCashOutRunning] = useState(false);

  const claimsAccount = address ? getAddress(address) : undefined;
  const claimsQueryKey = useMemo(
    () => ["campaigns-claims", chainId, claimsAccount] as const,
    [claimsAccount, chainId],
  );

  const query = useQuery({
    queryKey: claimsQueryKey,
    enabled: Boolean(claimsAccount && publicClient),
    queryFn: async () => {
      if (!claimsAccount || !publicClient) return [];
      return fetchCampaignsWithShareFor(publicClient, chainId, claimsAccount);
    },
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const rows = query.data ?? [];
  const totalUsd = sumAmountUsd(
    rows.map((r) => ({ amount: r.shareOf, marketKey: r.marketKey })),
    pricesQuery.data,
  );
  const cashOutMarkets = useMemo(() => cashOutMarketSummary(rows), [rows]);

  const refreshClaims = useCallback(async () => {
    if (!claimsAccount || !publicClient) {
      await queryClient.invalidateQueries({ queryKey: ["campaigns-claims"] });
      return;
    }
    // Prefer a live shareOf read over a stale cache entry left after claim.
    const fresh = await fetchCampaignsWithShareFor(
      publicClient,
      chainId,
      claimsAccount,
    );
    queryClient.setQueryData(claimsQueryKey, fresh);
    await queryClient.invalidateQueries({ queryKey: ["campaigns-claims"] });
  }, [claimsAccount, chainId, claimsQueryKey, publicClient, queryClient]);

  const cashOutSteps = useMemo((): TxStep[] => {
    if (!address || rows.length === 0) return [];
    const ballotRows = rows.filter((row) => row.ballotShare > BigInt(0));
    const chunks = chunkClaimCampaigns(ballotRows, CLAIM_MULTICALL_BATCH_SIZE);
    const multiBatch = chunks.length > 1;
    const claimSteps = chunks.map((chunk, i) => {
      const calls = chunk.map((row) =>
        encodeCampaignClaimCall(row.address, address),
      );
      const from = i * CLAIM_MULTICALL_BATCH_SIZE + 1;
      const to = i * CLAIM_MULTICALL_BATCH_SIZE + chunk.length;
      const label = multiBatch
        ? `Claim batch ${i + 1}/${chunks.length} (${from}–${to})`
        : `Claim ${chunk.length} campaign${chunk.length === 1 ? "" : "s"}`;
      return makeAddressWriteStep({
        key: `claim-batch-${i}`,
        label,
        displayLabelBtn: true,
        abi: multicall3Abi as never,
        address: MULTICALL3_ADDRESS,
        variables: {
          functionName: "aggregate3",
          args: [calls],
        },
      });
    });

    const beginCashOut: TxStep = {
      type: "custom",
      key: "begin-cashout",
      label: "Start cash-out",
      run: async () => {
        setCashOutRunning(true);
        return { skipped: true };
      },
    };

    const syncAfterClaim: TxStep = {
      type: "custom",
      key: "sync-claims-after-claim",
      label: "Sync claimable balances",
      displayLabelBtn: true,
      run: async (ctx) => {
        const fresh = await fetchCampaignsWithShareFor(
          ctx.publicClient,
          ctx.chainId,
          ctx.account,
        );
        ctx.queryClient.setQueryData(
          ["campaigns-claims", ctx.chainId, getAddress(ctx.account)],
          fresh,
        );
        return { skipped: false };
      },
    };

    const settleCalls = rows.flatMap((row) =>
      row.merkleLeaves.map((leaf) =>
        encodeCampaignSettleMerkleCall({
          campaign: row.address,
          roundId: BigInt(leaf.roundId),
          index: BigInt(leaf.index),
          account: address,
          amount: BigInt(leaf.amount),
          proof: leaf.proof,
        }),
      ),
    );
    const settleChunks = chunkClaimCampaigns(
      settleCalls,
      CLAIM_MULTICALL_BATCH_SIZE,
    );
    const settleSteps = settleChunks.map((chunk, i) =>
      makeAddressWriteStep({
        key: `settle-merkle-batch-${i}`,
        label:
          settleChunks.length > 1
            ? `Settle Merkle batch ${i + 1}/${settleChunks.length}`
            : `Settle ${chunk.length} Merkle leaf${chunk.length === 1 ? "" : "s"}`,
        displayLabelBtn: true,
        abi: multicall3Abi as never,
        address: MULTICALL3_ADDRESS,
        variables: {
          functionName: "aggregate3",
          args: [chunk],
        },
      }),
    );

    const merkleClaimRows = rows.filter((row) => row.merkleClaimable > BigInt(0));
    const merkleClaimChunks = chunkClaimCampaigns(
      merkleClaimRows,
      CLAIM_MULTICALL_BATCH_SIZE,
    );
    const merkleClaimSteps = merkleClaimChunks.map((chunk, i) => {
      const calls = chunk.map((row) =>
        encodeCampaignClaimRewardsCall(row.address, address),
      );
      return makeAddressWriteStep({
        key: `claim-rewards-batch-${i}`,
        label:
          merkleClaimChunks.length > 1
            ? `Claim rewards batch ${i + 1}/${merkleClaimChunks.length}`
            : `Claim ${chunk.length} campaign${chunk.length === 1 ? "" : "s"}`,
        displayLabelBtn: true,
        abi: multicall3Abi as never,
        address: MULTICALL3_ADDRESS,
        variables: {
          functionName: "aggregate3",
          args: [calls],
        },
      });
    });

    const swapSteps = buildCashOutToMusdSteps({
      rows,
      prices: pricesQuery.data,
      slippageBps: CASH_OUT_SLIPPAGE_BPS,
    });

    return [
      beginCashOut,
      ...claimSteps,
      ...settleSteps,
      ...merkleClaimSteps,
      syncAfterClaim,
      ...swapSteps,
    ];
  }, [address, rows, pricesQuery.data]);

  const showCashOutPanel = rows.length > 0 || cashOutRunning;

  if (!contractsReady) {
    return <ContractsUnavailable chainId={appChain.id} />;
  }

  if (!isConnected) {
    return (
      <div className="flex flex-col gap-3">
        <EmptyState
          eyebrow="Claims"
          title="Connect to cash out claimable yield"
          body="We list every campaign where you earned a creator reward. Claims pay Id20; cash-out then swaps that Id20 to MUSD on Mezo CL."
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
          value={
            <UsdTotal value={totalUsd} loading={pricesQuery.isLoading} />
          }
          meta={
            query.isFetching
              ? "Loading…"
              : `USD across ${rows.length} campaign${rows.length === 1 ? "" : "s"}`
          }
        />
        <AppStat
          label="Campaigns"
          value={String(rows.length)}
          meta="With claimable yield"
        />
        <AppStat
          label="Cash-out to"
          value="MUSD"
          meta={
            cashOutMarkets.length > 0
              ? `Via ${cashOutMarkets.join(" · ")}`
              : "Mezo CL swap after claim"
          }
        />
      </section>

      {query.isLoading && !cashOutRunning ? (
        <Panel title="Ready to cash out">
          <p className="m-0 px-5 py-8 text-sm text-mute">
            Scanning campaigns for your share…
          </p>
        </Panel>
      ) : !showCashOutPanel ? (
        <EmptyState
          eyebrow="Claims"
          title="Nothing to cash out"
          body="When a brand rewards your verified content, claim Id20 here, then cash out to MUSD."
          actionHref="/app/discover"
          actionLabel="Explore live briefs"
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 text-sm text-mute max-w-xl">
              Cash-out settles any remaining Merkle leaves, claims accumulated
              Id20 in Multicall3 batches of {CLAIM_MULTICALL_BATCH_SIZE}, then
              swaps received tokens to MUSD on Mezo CL (
              {CASH_OUT_SLIPPAGE_BPS / 100}% slippage). Each call in a batch
              must succeed or the whole batch reverts (so wallets estimate
              enough gas for the transfers).
            </p>
            <TransactionFlowButton
              steps={cashOutSteps}
              disabled={
                (pricesQuery.isLoading && !pricesQuery.data) ||
                rows.length === 0
              }
              onComplete={() => {
                void (async () => {
                  await refreshClaims();
                  setCashOutRunning(false);
                })();
              }}
              onError={() => {
                void (async () => {
                  await refreshClaims();
                  setCashOutRunning(false);
                })();
              }}
            >
              {rows.length === 0
                ? "Cash out"
                : rows.length === 1
                  ? "Cash out 1 campaign"
                  : `Cash out all (${rows.length})`}
            </TransactionFlowButton>
          </div>

          <Panel title="Ready to cash out">
            {rows.length === 0 ? (
              <p className="m-0 px-5 py-6 text-sm text-mute">
                {cashOutRunning
                  ? "Claims cleared on-chain. Finishing cash-out…"
                  : "No claimable share left."}
              </p>
            ) : (
              rows.map((row) => {
                const title = campaignDisplayName({
                  address: row.address,
                  metaName: row.meta?.name,
                });
                return (
                  <div
                    key={row.address}
                    className="grid grid-cols-1 sm:grid-cols-[1.4fr_0.7fr_0.8fr] gap-3 sm:gap-4 items-center px-5 py-4 border-b border-forest/10 last:border-b-0"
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
                    <UsdAmount
                      amount={row.shareOf}
                      marketKey={row.marketKey}
                      layout="stack"
                    />
                  </div>
                );
              })
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
