import type { QueryClient } from "@tanstack/react-query";
import type { Abi, Address, TransactionReceipt } from "viem";
import type { usePublicClient, useWriteContract } from "wagmi";
import type { GenericContractsDeclaration } from "@/contracts/types";
import contracts from "@/contracts/registry";

export type TxIconState = "idle" | "error" | "success" | "pending";

export type TxContractsDeclaration = typeof contracts;

export type TxNotifyPatch = {
  chainId?: number;
  dismissAfterMs?: number;
  message?: string;
  persistent?: boolean;
  txHash?: `0x${string}`;
  type?: "info" | "pending" | "success" | "error";
};

export type TxNotifyApi = {
  pendingTx: (
    title: string,
    message?: string,
    meta?: { chainId?: number },
  ) => string;
  update: (id: string, patch: TxNotifyPatch) => void;
  txSent: (id: string, hash: `0x${string}`) => void;
  txConfirmed: (id: string, message?: string) => void;
  txFailed: (id: string, message?: string) => void;
  info: (title: string, message?: string) => string;
  success: (title: string, message?: string) => string;
  error: (title: string, message?: string) => string;
  remove: (id: string) => void;
  clear: () => void;
};

export type TxStepResult = {
  key: string;
  label: string;
  skipped?: boolean;
  hash?: `0x${string}`;
  receipt?: TransactionReceipt;
};

export type TxFlowRuntimeContext = {
  account: Address;
  chainId: number;
  publicClient: NonNullable<ReturnType<typeof usePublicClient>>;
  writeAsync: ReturnType<typeof useWriteContract>["writeContractAsync"];
  contracts: TxContractsDeclaration;
  notify?: TxNotifyApi;
  queryClient: QueryClient;
};

export type TxWriteLifecycleHooks = {
  onPending?: (args: {
    key: string;
    label: string;
    ctx: TxFlowRuntimeContext;
  }) => unknown | Promise<unknown>;
  onAwaitingWalletConfirmation?: (args: {
    key: string;
    label: string;
    ctx: TxFlowRuntimeContext;
    meta: unknown;
  }) => void | Promise<void>;
  onTransactionSubmitted?: (args: {
    key: string;
    label: string;
    ctx: TxFlowRuntimeContext;
    hash: `0x${string}`;
    meta: unknown;
  }) => void | Promise<void>;
  onTransactionConfirmed?: (args: {
    key: string;
    label: string;
    ctx: TxFlowRuntimeContext;
    hash: `0x${string}`;
    receipt: unknown;
    meta: unknown;
  }) => void | Promise<void>;
  onTransactionFailed?: (args: {
    key: string;
    label: string;
    ctx: TxFlowRuntimeContext;
    error: unknown;
    message: string;
    meta: unknown;
  }) => void | Promise<void>;
};

export type TxWriteCall = {
  contract: { address: Address; abi: Abi };
  request: {
    functionName: string;
    args?: readonly unknown[] | Record<string, unknown>;
    value?: bigint;
  };
  confirmations?: number;
};

export type TxPreparedWriteStep = {
  type: "write";
  key: string;
  label: string;
  displayLabelBtn?: boolean;
  shouldSkip?: (ctx: TxFlowRuntimeContext) => Promise<boolean> | boolean;
  prepare: (
    ctx: TxFlowRuntimeContext,
    prev: TxStepResult[],
  ) => Promise<TxWriteCall> | TxWriteCall;
  onSimulated?: (
    simulation: Awaited<
      ReturnType<TxFlowRuntimeContext["publicClient"]["simulateContract"]>
    >,
  ) => void;
};

export type TxRunnableStep = {
  type: "custom";
  key: string;
  displayLabelBtn?: boolean;
  label: string;
  run: (
    ctx: TxFlowRuntimeContext,
  ) => Promise<"skip" | Omit<TxStepResult, "key" | "label">>;
};

export type TxStep = TxRunnableStep | TxPreparedWriteStep;

export type TxFlowBuilder = (ctx: {
  account: Address;
  chainId: number;
}) => TxStep[];

export type { GenericContractsDeclaration };
