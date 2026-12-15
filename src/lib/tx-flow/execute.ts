import { getExplorerTxUrl } from "@/lib/notifications/urls";
import { createTxNotificationLifecycle } from "@/lib/notifications/txLifecycle";
import { getParsedError } from "./getParsedError";
import type {
  TxFlowRuntimeContext,
  TxPreparedWriteStep,
  TxStepResult,
  TxWriteCall,
} from "./types";

export const ctxPrevResultsStore = new WeakMap<object, TxStepResult[]>();

const RECEIPT_WAIT_ATTEMPTS = 4;
const RECEIPT_WAIT_RETRY_MS = 4_000;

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

/**
 * Mezo RPCs sometimes lag behind inclusion. Retry receipt waits before treating
 * a submitted hash as failed; if still missing, point at the explorer (#17).
 */
async function waitForReceiptResilient(
  ctx: TxFlowRuntimeContext,
  hash: `0x${string}`,
  confirmations: number,
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < RECEIPT_WAIT_ATTEMPTS; attempt++) {
    try {
      return await ctx.publicClient.waitForTransactionReceipt({
        hash,
        confirmations,
      });
    } catch (error) {
      lastError = error;
      if (attempt < RECEIPT_WAIT_ATTEMPTS - 1) {
        await new Promise((resolve) =>
          setTimeout(resolve, RECEIPT_WAIT_RETRY_MS),
        );
      }
    }
  }

  const explorer = getExplorerTxUrl(ctx.chainId, hash);
  throw new Error(
    explorer
      ? `Sent, but confirmation is still pending. Check ${explorer} — if it succeeded there, refresh this page.`
      : `Sent, but confirmation is still pending for ${hash}. If it succeeded on the explorer, refresh this page.`,
    { cause: lastError },
  );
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

    const receipt = await waitForReceiptResilient(
      ctx,
      hash,
      call.confirmations ?? 1,
    );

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
