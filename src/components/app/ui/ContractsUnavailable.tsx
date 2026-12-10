"use client";

import { getContractsByChainId } from "@/contracts";
import { getAppChain } from "@/lib/web3/chains";
import { EmptyState } from "./EmptyState";

export function contractsDeployedOn(chainId: number): boolean {
  return getContractsByChainId(chainId) != null;
}

/** Empty / banner state when the active app chain has no registry entry. */
export function ContractsUnavailable({
  chainId,
  variant = "empty",
}: {
  chainId?: number;
  variant?: "empty" | "banner";
}) {
  const appChain = getAppChain();
  const id = chainId ?? appChain.id;
  const name = id === appChain.id ? appChain.name : `chain ${id}`;

  if (variant === "banner") {
    return (
      <div
        role="status"
        className="rounded-xl border border-tan/40 bg-tan/15 px-4 py-3 text-sm text-forest-deep"
      >
        <p className="m-0 font-semibold">
          Contracts are not deployed on {name} ({id}).
        </p>
        <p className="m-0 mt-1 text-mute">
          Switch to a network with a registered Mezucate factory, or wait for a
          mainnet deployment to be synced into the app registry.
        </p>
      </div>
    );
  }

  return (
    <EmptyState
      eyebrow="Network"
      title={`Contracts not deployed on ${name}`}
      body={`Mezucate has no factory/registry entry for chain ${id}. List, create, and claim flows stay disabled until a verified deployment is registered for this network.`}
    />
  );
}
