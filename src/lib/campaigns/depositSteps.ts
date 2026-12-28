import { getBlockchainTimeMs } from "@/lib/web3/blockchain-time";
import type { Address } from "viem";
import { campaignAbi, erc20Abi } from "@/lib/campaigns/abi";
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
import {
  makeAddressWriteStep,
  type TxPreparedWriteStep,
  type TxStep,
} from "@/lib/tx-flow";
import { resolveAppChainEnv } from "@/lib/web3/chains";
import {
  donateAssetForMarketKey,
  marketKeyForDonateAsset,
} from "./donateSteps";

/** Sponsor deposit funding asset → mPOS via Campaign.deposit. */
export type DepositAsset = "Id20" | "BTC" | "MEZO" | "MUSD";

export function depositAssetForMarketKey(
  marketKey: string | null | undefined,
): DepositAsset[] {
  const native = donateAssetForMarketKey(marketKey);
  const assets: DepositAsset[] = ["Id20"];
  if (native) assets.push(native);
  assets.push("MUSD");
  return assets;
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
 * Sponsor deposit → mPOS.
 *
 * - Id20: approve campaign → `Campaign.deposit`
 * - BTC / MEZO: Earn deposit → wrap → approve → `Campaign.deposit`
 * - MUSD: CL swap to wallet → approve → `Campaign.deposit` (quoted Id20 out)
 */
export function buildSponsorDepositSteps(input: {
  asset: DepositAsset;
  amount: bigint;
  account: Address;
  campaign: Address;
  marketKey: Id20Market["key"];
  id20Symbol: string;
  /** Current Id20 allowance to the campaign (Id20 path skip). */
  id20Allowance?: bigint;
  slippageBps?: number;
}): TxStep[] {
  if (input.amount <= BigInt(0)) return [];

  const env = resolveAppChainEnv();
  const market = getId20Market(input.marketKey, env);
  const amount = input.amount;
  const account = input.account;

  if (input.asset === "Id20") {
    const needsApprove =
      input.id20Allowance == null || input.id20Allowance < amount;
    return [
      makeAddressWriteStep({
        key: "deposit-approve-id20",
        label: `Approve ${input.id20Symbol}`,
        displayLabelBtn: true,
        abi: erc20Abi as never,
        address: market.id20,
        shouldSkip: async () => !needsApprove,
        variables: {
          functionName: "approve",
          args: [input.campaign, amount],
        },
      }),
      makeAddressWriteStep({
        key: "deposit-principal",
        label: "Deposit principal (mPOS)",
        displayLabelBtn: true,
        abi: campaignAbi as never,
        address: input.campaign,
        variables: {
          functionName: "deposit",
          args: [amount],
        },
      }),
    ];
  }

  if (input.asset === "BTC" || input.asset === "MEZO") {
    const expectedKey = marketKeyForDonateAsset(input.asset);
    if (expectedKey !== input.marketKey) {
      throw new Error(
        `Cannot deposit ${input.asset} into a ${input.marketKey} campaign`,
      );
    }

    const wrap = getEarnWrapMarket(input.marketKey);
    const ledger = getLedgerAddress(env);

    return [
      makeAddressWriteStep({
        key: "deposit-approve-underlying",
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
        key: "deposit-earn",
        label: `Deposit ${wrap.underlyingSymbol} into Aurove Earn`,
        displayLabelBtn: true,
        abi: ledgerEarnAbi as never,
        address: ledger,
        variables: {
          functionName: "depositErc20",
          args: [wrap.variant, wrap.epochs, amount, account],
        },
      }),
      makeAddressWriteStep({
        key: "deposit-wrap-id20",
        label: `Wrap tranche → ${market.key}`,
        displayLabelBtn: true,
        abi: ledgerEarnAbi as never,
        address: ledger,
        variables: {
          functionName: "safeTransferFrom",
          args: [account, market.id20, wrap.trancheId, amount, "0x"],
        },
      }),
      makeAddressWriteStep({
        key: "deposit-approve-id20",
        label: `Approve ${input.id20Symbol} for campaign`,
        displayLabelBtn: true,
        abi: erc20Abi as never,
        address: market.id20,
        shouldSkip: async (ctx) => {
          const allowance = await readErc20Allowance(
            ctx.publicClient,
            market.id20,
            ctx.account,
            input.campaign,
          );
          return allowance >= amount;
        },
        variables: {
          functionName: "approve",
          args: [input.campaign, amount],
        },
      }),
      makeAddressWriteStep({
        key: "deposit-principal",
        label: "Deposit principal (mPOS)",
        displayLabelBtn: true,
        abi: campaignAbi as never,
        address: input.campaign,
        variables: {
          functionName: "deposit",
          args: [amount],
        },
      }),
    ];
  }

  // MUSD → Id20 (to wallet) → Campaign.deposit
  const musd = getMusdToken(env);
  const router = getClSwapRouter(env);
  const route = donateMusdRouteForMarket(market, env);
  const slippageBps = input.slippageBps ?? CASH_OUT_SLIPPAGE_BPS;
  /** Filled in swap prepare; deposit clamps to this quoted out. */
  let quotedId20Out = BigInt(0);

  const swapStep: TxPreparedWriteStep = {
    type: "write",
    key: "deposit-swap-musd",
    label: `Swap ${musd.symbol} → ${market.key}`,
    displayLabelBtn: true,
    prepare: async (ctx) => {
      const deadline = swapDeadlineSeconds(await getBlockchainTimeMs());
      const quote = await quoteMusdToId20(ctx.publicClient, {
        account: ctx.account,
        router,
        route,
        recipient: ctx.account,
        amountIn: amount,
        slippageBps,
        deadline,
      });
      const amountOutMinimum = quote?.amountOutMinimum ?? BigInt(0);
      quotedId20Out = quote?.amountOut ?? BigInt(0);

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
                amountIn: amount,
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
              amountIn: amount,
              amountOutMinimum,
            },
          ],
        },
      };
    },
  };

  return [
    makeAddressWriteStep({
      key: "deposit-approve-musd",
      label: `Approve ${musd.symbol} for deposit swap`,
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
        return allowance >= amount;
      },
      variables: {
        functionName: "approve",
        args: [router, amount],
      },
    }),
    swapStep,
    {
      type: "write",
      key: "deposit-approve-id20",
      label: `Approve ${input.id20Symbol} for campaign`,
      displayLabelBtn: true,
      prepare: async (ctx) => {
        const balance = await readErc20Balance(
          ctx.publicClient,
          market.id20,
          ctx.account,
        );
        const approveAmount =
          quotedId20Out > BigInt(0) && quotedId20Out < balance
            ? quotedId20Out
            : balance;
        if (approveAmount <= BigInt(0)) {
          throw new Error(`No ${input.id20Symbol} after MUSD swap`);
        }
        return {
          contract: { address: market.id20, abi: erc20Abi as never },
          request: {
            functionName: "approve",
            args: [input.campaign, approveAmount],
          },
        };
      },
    } satisfies TxPreparedWriteStep,
    {
      type: "write",
      key: "deposit-principal",
      label: "Deposit principal (mPOS)",
      displayLabelBtn: true,
      prepare: async (ctx) => {
        const balance = await readErc20Balance(
          ctx.publicClient,
          market.id20,
          ctx.account,
        );
        let depositAmount = balance;
        if (quotedId20Out > BigInt(0) && quotedId20Out < depositAmount) {
          depositAmount = quotedId20Out;
        }
        if (depositAmount <= BigInt(0)) {
          throw new Error(`No ${input.id20Symbol} available to deposit`);
        }
        return {
          contract: { address: input.campaign, abi: campaignAbi as never },
          request: {
            functionName: "deposit",
            args: [depositAmount],
          },
        };
      },
    } satisfies TxPreparedWriteStep,
  ];
}
