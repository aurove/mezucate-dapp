import type { Abi, Address } from "viem";

import registry from "./registry";
import type { GenericContract } from "./types";

type Registry = typeof registry;
type ChainContracts = Registry[keyof Registry];

export type RegistryContractName = keyof ChainContracts;
export type RegistryChainId = keyof Registry & number;
export type RegistryContractConfig<TName extends RegistryContractName> = ChainContracts[TName] &
  GenericContract;
export type ContractsRegistry = ChainContracts;

/**
 * Resolve contracts for an exact chain id only.
 * Never fall back to another network (e.g. testnet when mainnet is missing).
 */
export function getContractsByChainId(chainId: number): ChainContracts | null {
  const active = registry[chainId as keyof Registry] as ChainContracts | undefined;
  if (active) return active;
  return null;
}

export function getContractConfig<TName extends RegistryContractName>(
  chainId: number,
  name: TName,
): RegistryContractConfig<TName> | null {
  const active = getContractsByChainId(chainId);
  if (!active?.[name]) return null;
  return active[name] as RegistryContractConfig<TName>;
}

export function getContractAbi<TName extends RegistryContractName>(
  chainId: number,
  name: TName,
): Abi | null {
  return getContractConfig(chainId, name)?.abi ?? null;
}

export function getContractAddress<TName extends RegistryContractName>(
  chainId: number,
  name: TName,
): Address | null {
  return getContractConfig(chainId, name)?.address ?? null;
}

export function getContractDeploymentBlock<TName extends RegistryContractName>(
  chainId: number,
  name: TName,
): number | null {
  const deploymentBlock = getContractConfig(chainId, name)?.deploymentBlock;
  return typeof deploymentBlock === "number" && Number.isInteger(deploymentBlock)
    ? deploymentBlock
    : null;
}
