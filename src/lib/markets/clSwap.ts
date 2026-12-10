import {
  concatHex,
  getAddress,
  numberToHex,
  type Address,
  type Hex,
} from "viem";
import { resolveAppChainEnv, type AppChainEnv } from "@/lib/web3/chains";
import type { Id20Market } from "./id20";
import { getMusdToken } from "./musd";

export const CL_POOL_TICK_SPACING = 200;
/** Default cash-out slippage (1%). */
export const CASH_OUT_SLIPPAGE_BPS = 100;

export const clSwapRouterAbi = [
  {
    type: "function",
    name: "exactInputSingle",
    stateMutability: "payable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "tokenIn", type: "address" },
          { name: "tokenOut", type: "address" },
          { name: "tickSpacing", type: "int24" },
          { name: "recipient", type: "address" },
          { name: "deadline", type: "uint256" },
          { name: "amountIn", type: "uint256" },
          { name: "amountOutMinimum", type: "uint256" },
          { name: "sqrtPriceLimitX96", type: "uint160" },
        ],
      },
    ],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
  {
    type: "function",
    name: "exactInput",
    stateMutability: "payable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "path", type: "bytes" },
          { name: "recipient", type: "address" },
          { name: "deadline", type: "uint256" },
          { name: "amountIn", type: "uint256" },
          { name: "amountOutMinimum", type: "uint256" },
        ],
      },
    ],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
] as const;

const CL_SWAP_ROUTER_BY_ENV: Record<AppChainEnv, Address> = {
  testnet: getAddress("0x3112908bB72ce9c26a321Eeb22EC8e051F3b6E6a"),
  mainnet: getAddress("0x37cDd11919ec3860eaD9efB8673d7476E5326225"),
};

export function getClSwapRouter(env = resolveAppChainEnv()): Address {
  return CL_SWAP_ROUTER_BY_ENV[env];
}

function encodeTickSpacing(value: number): Hex {
  if (!Number.isInteger(value) || value <= 0 || value > 0x7fffff) {
    throw new Error(`Invalid CL tick spacing: ${value}`);
  }
  return numberToHex(value, { size: 3 });
}

/** Slipstream exactInput path: tokenIn + tickSpacing + tokenOut (+ …). */
export function encodeClExactInputPath(
  hops: ReadonlyArray<{
    tokenIn: Address;
    tokenOut: Address;
    tickSpacing: number;
  }>,
): Hex {
  if (hops.length === 0) throw new Error("CL path requires at least one hop");
  const parts: Hex[] = [hops[0].tokenIn];
  for (const hop of hops) {
    parts.push(encodeTickSpacing(hop.tickSpacing), hop.tokenOut);
  }
  return concatHex(parts);
}

export type CashOutRoute =
  | {
      kind: "single";
      tokenIn: Address;
      tokenOut: Address;
      tickSpacing: number;
    }
  | {
      kind: "multi";
      path: Hex;
      tokenIn: Address;
      tokenOut: Address;
    };

function avBTCmAddress(env: AppChainEnv): Address {
  return env === "mainnet"
    ? getAddress("0xf333171788dE7005695b2E8FB9cAE97Ba9c4dD7a")
    : getAddress("0xf2aeB53d71CD541EFeaA37788F0841D7d21612F9");
}

/**
 * Cash-out routes on Mezo CL:
 * - avBTCm → MUSD (MUSD/avBTCm pool)
 * - avMEZOm → avBTCm → MUSD
 */
export function cashOutRouteForMarket(
  market: Id20Market,
  env = resolveAppChainEnv(),
): CashOutRoute {
  const musd = getMusdToken(env).address;
  if (market.key === "avBTCm") {
    return {
      kind: "single",
      tokenIn: market.id20,
      tokenOut: musd,
      tickSpacing: CL_POOL_TICK_SPACING,
    };
  }

  const avBTCm = avBTCmAddress(env);

  return {
    kind: "multi",
    tokenIn: market.id20,
    tokenOut: musd,
    path: encodeClExactInputPath([
      {
        tokenIn: market.id20,
        tokenOut: avBTCm,
        tickSpacing: CL_POOL_TICK_SPACING,
      },
      {
        tokenIn: avBTCm,
        tokenOut: musd,
        tickSpacing: CL_POOL_TICK_SPACING,
      },
    ]),
  };
}

/**
 * Donate (MUSD → campaign Id20) routes — reverse of cash-out:
 * - MUSD → avBTCm
 * - MUSD → avBTCm → avMEZOm
 * Swap recipient should be the campaign so Id20 lands as an unsolicited donation.
 */
export function donateMusdRouteForMarket(
  market: Id20Market,
  env = resolveAppChainEnv(),
): CashOutRoute {
  const musd = getMusdToken(env).address;
  if (market.key === "avBTCm") {
    return {
      kind: "single",
      tokenIn: musd,
      tokenOut: market.id20,
      tickSpacing: CL_POOL_TICK_SPACING,
    };
  }

  const avBTCm = avBTCmAddress(env);

  return {
    kind: "multi",
    tokenIn: musd,
    tokenOut: market.id20,
    path: encodeClExactInputPath([
      {
        tokenIn: musd,
        tokenOut: avBTCm,
        tickSpacing: CL_POOL_TICK_SPACING,
      },
      {
        tokenIn: avBTCm,
        tokenOut: market.id20,
        tickSpacing: CL_POOL_TICK_SPACING,
      },
    ]),
  };
}

export function applySlippageMinOut(
  amountOut: bigint,
  slippageBps: number,
): bigint {
  const bps = Math.max(0, Math.min(10_000, Math.floor(slippageBps)));
  return (amountOut * BigInt(10_000 - bps)) / BigInt(10_000);
}

export function swapDeadlineSeconds(fromMs = Date.now(), ttlSec = 20 * 60): bigint {
  return BigInt(Math.floor(fromMs / 1000) + ttlSec);
}

export type MusdToId20Quote = {
  amountOut: bigint;
  amountOutMinimum: bigint;
};

/**
 * Quote MUSD → Id20 on Mezo CL via router simulation (pool mid).
 * Spot-oracle floors diverge from pool mids and revert with "Too little received".
 */
export async function quoteMusdToId20(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- wagmi/viem publicClient simulateContract generics
  publicClient: { simulateContract: (...args: any[]) => Promise<{ result: unknown }> },
  args: {
    account: Address;
    router: Address;
    route: CashOutRoute;
    /** Swap recipient: campaign (donate) or the wallet (sponsor deposit). */
    recipient: Address;
    amountIn: bigint;
    slippageBps: number;
    deadline: bigint;
  },
): Promise<MusdToId20Quote | null> {
  try {
    if (args.route.kind === "single") {
      const { result } = await publicClient.simulateContract({
        address: args.router,
        abi: clSwapRouterAbi,
        functionName: "exactInputSingle",
        account: args.account,
        args: [
          {
            tokenIn: args.route.tokenIn,
            tokenOut: args.route.tokenOut,
            tickSpacing: args.route.tickSpacing,
            recipient: args.recipient,
            deadline: args.deadline,
            amountIn: args.amountIn,
            amountOutMinimum: BigInt(0),
            sqrtPriceLimitX96: BigInt(0),
          },
        ],
      });
      const amountOut = result as bigint;
      return {
        amountOut,
        amountOutMinimum: applySlippageMinOut(amountOut, args.slippageBps),
      };
    }

    const { result } = await publicClient.simulateContract({
      address: args.router,
      abi: clSwapRouterAbi,
      functionName: "exactInput",
      account: args.account,
      args: [
        {
          path: args.route.path,
          recipient: args.recipient,
          deadline: args.deadline,
          amountIn: args.amountIn,
          amountOutMinimum: BigInt(0),
        },
      ],
    });
    const amountOut = result as bigint;
    return {
      amountOut,
      amountOutMinimum: applySlippageMinOut(amountOut, args.slippageBps),
    };
  } catch {
    return null;
  }
}
