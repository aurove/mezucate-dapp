import {
  defaultId20ActivationTargets,
  id20GaugeActivationAbi,
  isId20ActivatedCachedOrOnChain,
  readId20ActivationCache,
  readId20Activated,
  writeId20ActivationCache,
  type Id20ActivationTarget,
} from "./activation";
import type { TxStep } from "@/lib/tx-flow/types";

export function makeId20ActivationSteps(
  targets: Id20ActivationTarget[] = defaultId20ActivationTargets(),
): TxStep[] {
  return targets.flatMap((target) => [
    {
      type: "write" as const,
      key: `id20-activate-${target.key}`,
      label: `Activate ${target.symbol}`,
      displayLabelBtn: true,
      shouldSkip: async (ctx) =>
        isId20ActivatedCachedOrOnChain({
          publicClient: ctx.publicClient,
          chainId: ctx.chainId,
          gauge: target.gauge,
          account: ctx.account,
        }),
      prepare: () => ({
        contract: {
          address: target.gauge,
          abi: id20GaugeActivationAbi,
        },
        request: { functionName: "activate", args: [] },
      }),
    },
    {
      type: "custom" as const,
      key: `id20-verify-activation-${target.key}`,
      label: `Confirm ${target.symbol} activation`,
      run: async (ctx) => {
        if (
          readId20ActivationCache(ctx.chainId, target.gauge, ctx.account)
        ) {
          return "skip" as const;
        }
        const activated = await readId20Activated({
          publicClient: ctx.publicClient,
          gauge: target.gauge,
          account: ctx.account,
        });
        if (!activated) {
          throw new Error(
            `${target.symbol} Id20 activation could not be confirmed.`,
          );
        }
        writeId20ActivationCache(ctx.chainId, target.gauge, ctx.account);
        return "skip" as const;
      },
    },
  ]);
}
