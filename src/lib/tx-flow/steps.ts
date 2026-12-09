import type { Abi, Address } from "viem";
import type { GenericContractsDeclaration } from "@/contracts/types";
import type {
  TxContractsDeclaration,
  TxFlowRuntimeContext,
  TxPreparedWriteStep,
  TxStepResult,
  TxWriteCall,
} from "./types";

export function getContractMetaUnsafe(
  contractName: string,
  chainId: number,
  contracts: TxContractsDeclaration,
) {
  const chainContracts = (contracts as GenericContractsDeclaration)[chainId];
  const meta = chainContracts?.[contractName as keyof typeof chainContracts] as
    | { address?: Address; abi: Abi }
    | undefined;
  if (!meta?.address) {
    throw new Error(
      `Missing deployment or address for ${contractName} on chainId=${chainId}`,
    );
  }
  return meta as { address: Address; abi: Abi };
}

type ContractWriteStepConfig = {
  key: string;
  label: string;
  displayLabelBtn?: boolean;
  contractName: string;
  variables:
    | { functionName: string; args?: readonly unknown[] }
    | ((args: {
        prev: TxStepResult[];
      }) =>
        | { functionName: string; args?: readonly unknown[] }
        | Promise<{ functionName: string; args?: readonly unknown[] }>);
  confirmations?: number;
  shouldSkip?: (ctx: TxFlowRuntimeContext) => Promise<boolean> | boolean;
  onSimulated?: TxPreparedWriteStep["onSimulated"];
};

export function makeContractWriteStep(
  cfg: ContractWriteStepConfig,
): TxPreparedWriteStep {
  return {
    type: "write",
    key: cfg.key,
    label: cfg.label,
    displayLabelBtn: cfg.displayLabelBtn,
    shouldSkip: cfg.shouldSkip,
    onSimulated: cfg.onSimulated,
    prepare: async (ctx, prev) => {
      const contract = getContractMetaUnsafe(
        cfg.contractName,
        ctx.chainId,
        ctx.contracts,
      );
      const request =
        typeof cfg.variables === "function"
          ? await cfg.variables({ prev })
          : cfg.variables;
      return {
        contract,
        request,
        confirmations: cfg.confirmations,
      } satisfies TxWriteCall;
    },
  };
}

type AddressWriteStepConfig = {
  key: string;
  label: string;
  displayLabelBtn?: boolean;
  abi: Abi;
  address: Address;
  variables:
    | { functionName: string; args?: readonly unknown[]; value?: bigint }
    | ((args: {
        prev: TxStepResult[];
      }) =>
        | { functionName: string; args?: readonly unknown[]; value?: bigint }
        | Promise<{
            functionName: string;
            args?: readonly unknown[];
            value?: bigint;
          }>);
  confirmations?: number;
  shouldSkip?: (ctx: TxFlowRuntimeContext) => Promise<boolean> | boolean;
  onSimulated?: TxPreparedWriteStep["onSimulated"];
};

export function makeAddressWriteStep(
  cfg: AddressWriteStepConfig,
): TxPreparedWriteStep {
  return {
    type: "write",
    key: cfg.key,
    label: cfg.label,
    displayLabelBtn: cfg.displayLabelBtn,
    shouldSkip: cfg.shouldSkip,
    onSimulated: cfg.onSimulated,
    prepare: async (_ctx, prev) => {
      const request =
        typeof cfg.variables === "function"
          ? await cfg.variables({ prev })
          : cfg.variables;
      return {
        contract: { address: cfg.address, abi: cfg.abi },
        request,
        confirmations: cfg.confirmations,
      } satisfies TxWriteCall;
    },
  };
}
