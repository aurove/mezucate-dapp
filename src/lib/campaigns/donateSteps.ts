import { getBlockchainTimeMs } from "@/lib/web3/blockchain-time";
import type { Address } from "viem";
import { erc20Abi } from "@/lib/campaigns/abi";
import {
  CASH_OUT_SLIPPAGE_BPS,
  clSwapRouterAbi,
  donateMusdRouteForMarket,
  getClSwapRouter,
  quoteMusdToId20,
  swapDeadlineSeconds,
} from "@/lib/markets/clSwap";
import {
  getEarnWrapMarket,
  getLedgerAddress,
  ledgerEarnAbi,
} from "@/lib/markets/earn";
import { getId20Market, type Id20Market } from "@/lib/markets/id20";
import { getMusdToken } from "@/lib/markets/musd";
import type { SpotPrices } from "@/lib/prices";
import {
  makeAddressWriteStep,
  type TxPreparedWriteStep,
  type TxStep,
} from "@/lib/tx-flow";
import { resolveAppChainEnv } from "@/lib/web3/chains";

/**
 * UI asset for donate:
 * - Id20: direct ERC-20 transfer into the campaign (raises accruedYield)
 * - BTC / MEZO: Earn-wrap then transfer Id20
 * - MUSD: CL swap with campaign as recipient
 */
export type DonateAsset = "Id20" | "BTC" | "MEZO" | "MUSD";

export function donateAssetForMarketKey(
  marketKey: string | null | undefined,
): "BTC" | "MEZO" | null {
  if (marketKey === "avBTCm") return "BTC";
  if (marketKey === "avMEZOm") return "MEZO";
  return null;
}

export function marketKeyForDonateAsset(
  asset: DonateAsset,
): Id20Market["key"] | null {
  if (asset === "BTC") return "avBTCm";
  if (asset === "MEZO") return "avMEZOm";
  return null;
}

async function readErc20Balance(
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

async function readErc20Allowance(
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

/**
 * Donate into a campaign as an unsolicited Id20 transfer (raises accruedYield).
 *
 * - Id20: `transfer` Id20 to the campaign. Surplus accounting uses the
 *   campaign's post-transfer ERC-20 balance, so fee-on-transfer tokens credit
 *   only what arrived.
 * - BTC / MEZO: approve Ledger → `depositErc20` (managed tranche) → wrap
 *   ERC-1155 → Id20 → transfer the Id20 actually received to the campaign.
 * - MUSD: approve CL router → swap MUSD → campaign Id20 with recipient = campaign.
 */
export function buildDonateSteps(input: {
  asset: DonateAsset;
  amount: bigint;
  /** Connected wallet — Earn deposit `to` and wrap `from`. */
  account: Address;
  campaign: Address;
  marketKey: Id20Market["key"];
  prices: SpotPrices | null | undefined;
  slippageBps?: number;
  id20Symbol?: string;
}): TxStep[] {
  if (input.amount <= BigInt(0)) return [];

  const env = resolveAppChainEnv();
  const market = getId20Market(input.marketKey, env);

  if (input.asset === "Id20") {
    const amount = input.amount;
    const symbol = input.id20Symbol ?? market.key;
    return [
      makeAddressWriteStep({
        key: "donate-transfer-id20-direct",
        label: `Donate ${symbol} to campaign`,
        displayLabelBtn: true,
        abi: erc20Abi as never,
        address: market.id20,
        variables: {
          functionName: "transfer",
          args: [input.campaign, amount],
        },
      }),
    ];
  }

  if (input.asset === "BTC" || input.asset === "MEZO") {
    const expectedKey = marketKeyForDonateAsset(input.asset);
    if (expectedKey !== input.marketKey) {
      throw new Error(
        `Cannot donate ${input.asset} into a ${input.marketKey} campaign`,
      );
    }

    const wrap = getEarnWrapMarket(input.marketKey);
    const ledger = getLedgerAddress(env);
    const amount = input.amount;
    const account = input.account;
    let id20BeforeWrap = BigInt(0);

    return [
      makeAddressWriteStep({
        key: "donate-approve-underlying",
        label: `Approve ${wrap.underlyingSymbol} for Earn deposit`,
        displayLabelBtn: true,
        abi: erc20Abi as never,
        address: wrap.underlying,
        shouldSkip: async (ctx) => {
          const allowance = await readErc20Allowance(
            ctx.publicClient,
            wrap.underlying,
            ctx.account,
            ledger,
          );
          return allowance >= amount;
        },
        variables: {
          functionName: "approve",
          args: [ledger, amount],
        },
      }),
      makeAddressWriteStep({
        key: "donate-deposit-earn",
        label: `Deposit ${wrap.underlyingSymbol} into Aurove Earn`,
        displayLabelBtn: true,
        abi: ledgerEarnAbi as never,
        address: ledger,
        variables: {
          functionName: "depositErc20",
          args: [wrap.variant, wrap.epochs, amount, account],
        },
      }),
      {
        type: "write",
        key: "donate-wrap-id20",
        label: `Wrap tranche → ${market.key}`,
        displayLabelBtn: true,
        prepare: async (ctx) => {
          id20BeforeWrap = await readErc20Balance(
            ctx.publicClient,
            market.id20,
            ctx.account,
          );
          return {
            contract: { address: ledger, abi: ledgerEarnAbi as never },
            request: {
              functionName: "safeTransferFrom",
              args: [account, market.id20, wrap.trancheId, amount, "0x"],
            },
          };
        },
      } satisfies TxPreparedWriteStep,
      {
        type: "write",
        key: "donate-transfer-id20",
        label: `Donate ${market.key} to campaign`,
        displayLabelBtn: true,
        prepare: async (ctx) => {
          const id20AfterWrap = await readErc20Balance(
            ctx.publicClient,
            market.id20,
            ctx.account,
          );
          const received =
            id20AfterWrap > id20BeforeWrap
              ? id20AfterWrap - id20BeforeWrap
              : BigInt(0);
          if (received <= BigInt(0)) {
            throw new Error(`No ${market.key} received after wrap`);
          }
          return {
            contract: { address: market.id20, abi: erc20Abi as never },
            request: {
              functionName: "transfer",
              args: [input.campaign, received],
            },
          };
        },
      } satisfies TxPreparedWriteStep,
    ];
  }

  // MUSD → Id20 swap straight into the campaign (donation).
  const musd = getMusdToken(env);
  const router = getClSwapRouter(env);
  const route = donateMusdRouteForMarket(market, env);
  const slippageBps = input.slippageBps ?? CASH_OUT_SLIPPAGE_BPS;
  const amountIn = input.amount;

  const steps: TxStep[] = [
    makeAddressWriteStep({
      key: "donate-approve-musd",
      label: `Approve ${musd.symbol} for donate swap`,
      displayLabelBtn: true,
      abi: erc20Abi as never,
      address: musd.address,
      shouldSkip: async (ctx) => {
        const allowance = await readErc20Allowance(
          ctx.publicClient,
          musd.address,
          ctx.account,
          router,
        );
        return allowance >= amountIn;
      },
      variables: {
        functionName: "approve",
        args: [router, amountIn],
      },
    }),
  ];

  const swapStep: TxPreparedWriteStep = {
    type: "write",
    key: "donate-swap-musd",
    label: `Swap ${musd.symbol} → ${market.key} into campaign`,
    displayLabelBtn: true,
    prepare: async (ctx) => {
      const deadline = swapDeadlineSeconds(await getBlockchainTimeMs());
      const quote = await quoteMusdToId20(ctx.publicClient, {
        account: ctx.account,
        router,
        route,
        recipient: input.campaign,
        amountIn,
        slippageBps,
        deadline,
      });
      const amountOutMinimum = quote?.amountOutMinimum ?? BigInt(0);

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
                recipient: input.campaign,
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
              recipient: input.campaign,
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
  return steps;
}

/** Re-export wrap helper for UI balance reads. */
export { earnWrapMarketForDonateAsset } from "@/lib/markets/earn";
