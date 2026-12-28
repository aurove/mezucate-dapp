import { getBlockchainTimeMs } from "@/lib/web3/blockchain-time";
import type { Address } from "viem";
import { erc20Abi } from "@/lib/campaigns/abi";
import {
  CASH_OUT_SLIPPAGE_BPS,
  applySlippageMinOut,
  cashOutRouteForMarket,
  clSwapRouterAbi,
  getClSwapRouter,
  swapDeadlineSeconds,
} from "@/lib/markets/clSwap";
import { getId20Market, type Id20Market } from "@/lib/markets/id20";
import { getMusdToken } from "@/lib/markets/musd";
import {
  amountToUsd,
  priceUsdForMarket,
  type SpotPrices,
} from "@/lib/prices";
import {
  makeAddressWriteStep,
  type TxPreparedWriteStep,
  type TxStep,
} from "@/lib/tx-flow";
import { resolveAppChainEnv } from "@/lib/web3/chains";

export type ClaimableCashOutRow = {
  shareOf: bigint;
  marketKey: string | null;
};

function groupClaimedByMarket(
  rows: ReadonlyArray<ClaimableCashOutRow>,
): Map<Id20Market["key"], bigint> {
  const totals = new Map<Id20Market["key"], bigint>();
  for (const row of rows) {
    if (row.marketKey !== "avBTCm" && row.marketKey !== "avMEZOm") continue;
    if (row.shareOf <= BigInt(0)) continue;
    totals.set(row.marketKey, (totals.get(row.marketKey) ?? BigInt(0)) + row.shareOf);
  }
  return totals;
}

async function readId20Balance(
  publicClient: {
    readContract: (args: {
      address: Address;
      abi: typeof erc20Abi;
      functionName: "balanceOf";
      args: readonly [Address];
    }) => Promise<bigint>;
  },
  token: Address,
  owner: Address,
): Promise<bigint> {
  return publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [owner],
  });
}

async function readAllowance(
  publicClient: {
    readContract: (args: {
      address: Address;
      abi: typeof erc20Abi;
      functionName: "allowance";
      args: readonly [Address, Address];
    }) => Promise<bigint>;
  },
  token: Address,
  owner: Address,
  spender: Address,
): Promise<bigint> {
  return publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [owner, spender],
  });
}

function resolveAmountIn(balance: bigint, expectedClaimed: bigint): bigint {
  return balance < expectedClaimed ? balance : expectedClaimed;
}

function expectedMusdOut(
  amountIn: bigint,
  marketKey: Id20Market["key"],
  prices: SpotPrices | null | undefined,
): bigint | null {
  if (!prices) return null;
  const id20Usd = priceUsdForMarket(marketKey, prices);
  const musdUsd = prices.musdUsd;
  if (id20Usd == null || musdUsd == null || !(musdUsd > 0)) return null;
  const usd = amountToUsd(amountIn, 18, id20Usd);
  if (usd == null) return null;
  const musdHuman = usd / musdUsd;
  if (!Number.isFinite(musdHuman) || musdHuman <= 0) return null;
  const raw = Math.floor(musdHuman * 1e18);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  return BigInt(raw);
}

/**
 * After claim batches, approve + swap each Id20 market's claimed amount to MUSD
 * via Mezo CLSwapRouter (avBTCm direct; avMEZOm via avBTCm).
 */
export function buildCashOutToMusdSteps(input: {
  rows: ReadonlyArray<ClaimableCashOutRow>;
  prices: SpotPrices | null | undefined;
  slippageBps?: number;
}): TxStep[] {
  const env = resolveAppChainEnv();
  const router = getClSwapRouter(env);
  const musd = getMusdToken(env);
  const slippageBps = input.slippageBps ?? CASH_OUT_SLIPPAGE_BPS;
  const grouped = groupClaimedByMarket(input.rows);
  const steps: TxStep[] = [];

  for (const [marketKey, expectedClaimed] of grouped) {
    if (expectedClaimed <= BigInt(0)) continue;
    const market = getId20Market(marketKey, env);
    const route = cashOutRouteForMarket(market, env);

    steps.push(
      makeAddressWriteStep({
        key: `cashout-approve-${marketKey}`,
        label: `Approve ${market.key} for cash-out`,
        displayLabelBtn: true,
        abi: erc20Abi as never,
        address: market.id20,
        shouldSkip: async (ctx) => {
          const balance = await readId20Balance(
            ctx.publicClient,
            market.id20,
            ctx.account,
          );
          const amountIn = resolveAmountIn(balance, expectedClaimed);
          if (amountIn <= BigInt(0)) return true;
          const allowance = await readAllowance(
            ctx.publicClient,
            market.id20,
            ctx.account,
            router,
          );
          return allowance >= amountIn;
        },
        variables: {
          functionName: "approve",
          args: [router, expectedClaimed],
        },
      }),
    );

    const swapStep: TxPreparedWriteStep = {
      type: "write",
      key: `cashout-swap-${marketKey}`,
      label: `Swap ${market.key} → ${musd.symbol}`,
      displayLabelBtn: true,
      shouldSkip: async (ctx) => {
        const balance = await readId20Balance(
          ctx.publicClient,
          market.id20,
          ctx.account,
        );
        return resolveAmountIn(balance, expectedClaimed) <= BigInt(0);
      },
      prepare: async (ctx) => {
        const balance = await readId20Balance(
          ctx.publicClient,
          market.id20,
          ctx.account,
        );
        const amountIn = resolveAmountIn(balance, expectedClaimed);
        if (amountIn <= BigInt(0)) {
          throw new Error(`No ${market.key} balance to cash out`);
        }

        const expectedOut = expectedMusdOut(amountIn, marketKey, input.prices);
        const amountOutMinimum =
          expectedOut != null
            ? applySlippageMinOut(expectedOut, slippageBps)
            : BigInt(0);
        const deadline = swapDeadlineSeconds(await getBlockchainTimeMs());

        if (route.kind === "single") {
          return {
            contract: { address: router, abi: clSwapRouterAbi as never },
            request: {
              functionName: "exactInputSingle",
              args: [
                {
                  tokenIn: route.tokenIn,
                  tokenOut: route.tokenOut,
                  tickSpacing: route.tickSpacing,
                  recipient: ctx.account,
                  deadline,
                  amountIn,
                  amountOutMinimum,
                  sqrtPriceLimitX96: BigInt(0),
                },
              ],
            },
          };
        }

        return {
          contract: { address: router, abi: clSwapRouterAbi as never },
          request: {
            functionName: "exactInput",
            args: [
              {
                path: route.path,
                recipient: ctx.account,
                deadline,
                amountIn,
                amountOutMinimum,
              },
            ],
          },
        };
      },
    };
    steps.push(swapStep);
  }

  return steps;
}

export function cashOutMarketSummary(
  rows: ReadonlyArray<ClaimableCashOutRow>,
): Id20Market["key"][] {
  return [...groupClaimedByMarket(rows).keys()];
}
