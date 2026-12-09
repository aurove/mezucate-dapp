import { createTxNotificationLifecycle } from "@/lib/notifications/txLifecycle";
import { getParsedError } from "./getParsedError";
import type {
  TxFlowRuntimeContext,
  TxPreparedWriteStep,
  TxStepResult,
  TxWriteCall,
} from "./types";

export const ctxPrevResultsStore = new WeakMap<object, TxStepResult[]>();

export function bindStepResultsStore(ctx: object, results: TxStepResult[]) {
  ctxPrevResultsStore.set(ctx, results);
}

export function getPrevStepResults(ctx: object): TxStepResult[] {
  return ctxPrevResultsStore.get(ctx) ?? [];
}

function normalizeArgs(
  args: TxWriteCall["request"]["args"],
): readonly unknown[] | undefined {
  if (args == null) return undefined;
  if (Array.isArray(args)) return args;
  return Object.values(args);
}

async function simulateWriteCall(ctx: TxFlowRuntimeContext, call: TxWriteCall) {
  const { contract, request } = call;
  return ctx.publicClient.simulateContract({
    account: ctx.account,
    abi: contract.abi,
    address: contract.address,
    functionName: request.functionName as never,
    args: normalizeArgs(request.args) as never,
    ...(request.value != null ? { value: request.value } : {}),
  });
}

export async function executePreparedWriteStep(
  step: TxPreparedWriteStep,
  ctx: TxFlowRuntimeContext,
) {
  if (step.shouldSkip) {
    const skip = await step.shouldSkip(ctx);
    if (skip) return "skip" as const;
  }

  const lifecycle = createTxNotificationLifecycle(step.label);
  const meta = await lifecycle.onPending?.({
    key: step.key,
    label: step.label,
    ctx,
  });

  try {
    const call = await step.prepare(ctx, getPrevStepResults(ctx));
    const simulation = await simulateWriteCall(ctx, call);
    step.onSimulated?.(simulation as never);

    if (lifecycle.onAwaitingWalletConfirmation) {
      await lifecycle.onAwaitingWalletConfirmation({
        key: step.key,
        label: step.label,
        ctx,
        meta,
      });
    }

    const hash = (await ctx.writeAsync(
      simulation.request as Parameters<TxFlowRuntimeContext["writeAsync"]>[0],
    )) as `0x${string}`;

    if (lifecycle.onTransactionSubmitted) {
      await lifecycle.onTransactionSubmitted({
        key: step.key,
        label: step.label,
        ctx,
        hash,
        meta,
      });
    }

    const receipt = await ctx.publicClient.waitForTransactionReceipt({
      hash,
      confirmations: call.confirmations ?? 1,
    });

    if (lifecycle.onTransactionConfirmed) {
      await lifecycle.onTransactionConfirmed({
        key: step.key,
        label: step.label,
        ctx,
        hash,
        receipt,
        meta,
      });
    }

    return { hash, receipt };
  } catch (error) {
    if (lifecycle.onTransactionFailed) {
      await lifecycle.onTransactionFailed({
        key: step.key,
        label: step.label,
        ctx,
        error,
        message: getParsedError(error),
        meta,
      });
    }
    throw error;
  }
}
