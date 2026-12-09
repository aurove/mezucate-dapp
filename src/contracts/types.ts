import type { Abi, Address } from "viem";

export type InheritedFunctions = { readonly [key: string]: string };

export type GenericContract = {
  address?: Address;
  abi: Abi;
  deploymentBlock?: number;
  linkedData?: Readonly<Record<string, unknown>>;
  inheritedFunctions?: InheritedFunctions;
  external?: true;
};

export type GenericContractsDeclaration = {
  [chainId: number]: {
    [contractName: string]: GenericContract;
  };
};

export type ContractName = string;
export type Contract = GenericContract;
export type ContractAbi = Contract["abi"];
