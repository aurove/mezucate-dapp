import {
  getAddress,
  parseAbiItem,
  type Address,
  type PublicClient,
  type WalletClient,
} from "viem";
import {
  campaignAbi,
  erc20Abi,
  LEGACY_CAMPAIGN_FACTORY,
  legacyCampaignAbi,
  positionMintedEvent,
  positionRegistryAbi,
} from "./abi";
import { getLogsChunked } from "./getLogsChunked";
import { getAppChain } from "@/lib/web3/chains";
import {
  activationTargetForId20,
  defaultId20ActivationTargets,
  ensureId20Activated,
} from "@/lib/id20";

const mintedEvent = parseAbiItem(positionMintedEvent);

export type MigratedFundsResult = {
  principalMoved: bigint;
  yieldMoved: bigint;
  leftoverPrincipal: bigint;
  leftoverAllocated: bigint;
  notes: string[];
};

export function defaultMigrationNotice(successor: Address): string {
  return [
    `This campaign has moved to a Merkle rewards campaign at ${getAddress(successor)}.`,
    "Sponsors can still withdraw remaining principal here.",
    "Recipients can still claim unpaid ballot rewards on this address.",
  ].join(" ");
}

async function waitForTx(publicClient: PublicClient, hash: `0x${string}`) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new Error(`Transaction failed: ${hash}`);
  }
  return receipt;
}

async function writeAndWait(input: {
  walletClient: WalletClient;
  publicClient: PublicClient;
  account: Address;
  address: Address;
  abi: typeof campaignAbi | typeof legacyCampaignAbi | typeof erc20Abi;
  functionName: string;
  args?: readonly unknown[];
}) {
  const hash = await input.walletClient.writeContract({
    account: input.account,
    chain: input.walletClient.chain ?? getAppChain(),
    address: input.address,
    abi: input.abi as never,
    functionName: input.functionName as never,
    args: (input.args ?? []) as never,
  });
  await waitForTx(input.publicClient, hash);
  return hash;
}

async function readBalance(
  publicClient: PublicClient,
  token: Address,
  owner: Address,
) {
  return publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [owner],
  });
}

async function listOwnedPositions(input: {
  publicClient: PublicClient;
  chainId: number;
  campaign: Address;
  registry: Address;
  owner: Address;
}) {
  const legacy = LEGACY_CAMPAIGN_FACTORY[
    input.chainId as keyof typeof LEGACY_CAMPAIGN_FACTORY
  ];
  const fromBlock = BigInt(legacy?.deploymentBlock ?? 0);
  const logs = await getLogsChunked(input.publicClient, {
    address: input.registry,
    event: mintedEvent,
    args: { vault: input.campaign },
    fromBlock,
    toBlock: "latest",
  });
  const tokenIds = [
    ...new Set(
      logs
        .map((log) => {
          const args = (log as { args?: { tokenId?: bigint } }).args;
          return args?.tokenId;
        })
        .filter((id): id is bigint => id != null),
    ),
  ];

  const owned: Array<{ tokenId: bigint; amount: bigint }> = [];
  for (const tokenId of tokenIds) {
    try {
      const [owner, amount, vault] = await Promise.all([
        input.publicClient.readContract({
          address: input.registry,
          abi: positionRegistryAbi,
          functionName: "ownerOf",
          args: [tokenId],
        }),
        input.publicClient.readContract({
          address: input.registry,
          abi: positionRegistryAbi,
          functionName: "amountOf",
          args: [tokenId],
        }),
        input.publicClient.readContract({
          address: input.registry,
          abi: positionRegistryAbi,
          functionName: "vaultOf",
          args: [tokenId],
        }),
      ]);
      if (
        getAddress(owner) === getAddress(input.owner) &&
        getAddress(vault) === getAddress(input.campaign) &&
        amount > BigInt(0)
      ) {
        owned.push({ tokenId, amount });
      }
    } catch {
      // Burned or unreadable positions stay on the old campaign.
    }
  }
  return owned;
}

async function ensureAllowance(input: {
  walletClient: WalletClient;
  publicClient: PublicClient;
  account: Address;
  token: Address;
  spender: Address;
  amount: bigint;
}) {
  if (input.amount === BigInt(0)) return;
  const allowance = await input.publicClient.readContract({
    address: input.token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [input.account, input.spender],
  });
  if (allowance >= input.amount) return;
  await writeAndWait({
    walletClient: input.walletClient,
    publicClient: input.publicClient,
    account: input.account,
    address: input.token,
    abi: erc20Abi,
    functionName: "approve",
    args: [input.spender, input.amount],
  });
}

/**
 * Move funds the connected creator can legally relocate:
 * their own principal NFTs, harvested gauge yield, unallocated surplus,
 * and any ballot share already credited to the creator.
 * Other sponsors' principal and other recipients' unpaid shares stay put.
 */
export async function migrateLegacyCampaignFunds(input: {
  walletClient: WalletClient;
  publicClient: PublicClient;
  chainId: number;
  account: Address;
  legacyCampaign: Address;
  successor: Address;
  id20: Address;
  registry: Address;
}): Promise<MigratedFundsResult> {
  const notes: string[] = [];
  const account = getAddress(input.account);
  const legacy = getAddress(input.legacyCampaign);
  const successor = getAddress(input.successor);
  const id20 = getAddress(input.id20);

  const activationTarget = activationTargetForId20(id20);
  await ensureId20Activated({
    publicClient: input.publicClient,
    walletClient: input.walletClient,
    chainId: input.chainId,
    account,
    targets: activationTarget
      ? [activationTarget]
      : defaultId20ActivationTargets(),
  });

  try {
    await writeAndWait({
      walletClient: input.walletClient,
      publicClient: input.publicClient,
      account,
      address: legacy,
      abi: campaignAbi,
      functionName: "claimGaugeRewards",
    });
  } catch {
    // Nothing to harvest, or the gauge claim is temporarily unavailable.
  }

  const positions = await listOwnedPositions({
    publicClient: input.publicClient,
    chainId: input.chainId,
    campaign: legacy,
    registry: input.registry,
    owner: account,
  });

  let principalMoved = BigInt(0);
  for (const position of positions) {
    const before = await readBalance(input.publicClient, id20, account);
    await writeAndWait({
      walletClient: input.walletClient,
      publicClient: input.publicClient,
      account,
      address: legacy,
      abi: campaignAbi,
      functionName: "withdraw",
      args: [position.tokenId, position.amount],
    });
    const after = await readBalance(input.publicClient, id20, account);
    principalMoved += after > before ? after - before : BigInt(0);
  }

  const unallocated = await input.publicClient.readContract({
    address: legacy,
    abi: campaignAbi,
    functionName: "unallocatedYield",
  });
  if (unallocated > BigInt(0)) {
    await writeAndWait({
      walletClient: input.walletClient,
      publicClient: input.publicClient,
      account,
      address: legacy,
      abi: legacyCampaignAbi,
      functionName: "allocateRewards",
      args: [[account], [unallocated]],
    });
  }

  const creatorShare = await input.publicClient.readContract({
    address: legacy,
    abi: legacyCampaignAbi,
    functionName: "shareOf",
    args: [account],
  });
  let yieldMoved = BigInt(0);
  if (creatorShare > BigInt(0)) {
    const before = await readBalance(input.publicClient, id20, account);
    await writeAndWait({
      walletClient: input.walletClient,
      publicClient: input.publicClient,
      account,
      address: legacy,
      abi: legacyCampaignAbi,
      functionName: "claim",
      args: [account],
    });
    const after = await readBalance(input.publicClient, id20, account);
    yieldMoved = after > before ? after - before : BigInt(0);
  }

  if (principalMoved > BigInt(0)) {
    await ensureAllowance({
      walletClient: input.walletClient,
      publicClient: input.publicClient,
      account,
      token: id20,
      spender: successor,
      amount: principalMoved + yieldMoved,
    });
    await writeAndWait({
      walletClient: input.walletClient,
      publicClient: input.publicClient,
      account,
      address: successor,
      abi: campaignAbi,
      functionName: "deposit",
      args: [principalMoved],
    });
  }

  if (yieldMoved > BigInt(0)) {
    await ensureAllowance({
      walletClient: input.walletClient,
      publicClient: input.publicClient,
      account,
      token: id20,
      spender: successor,
      amount: yieldMoved,
    });
    await writeAndWait({
      walletClient: input.walletClient,
      publicClient: input.publicClient,
      account,
      address: successor,
      abi: campaignAbi,
      functionName: "donate",
      args: [yieldMoved],
    });
  }

  const leftoverPrincipal = await input.publicClient.readContract({
    address: legacy,
    abi: campaignAbi,
    functionName: "totalPrincipal",
  });
  const leftoverAllocated = await input.publicClient.readContract({
    address: legacy,
    abi: campaignAbi,
    functionName: "allocatedYield",
  });

  if (principalMoved === BigInt(0) && yieldMoved === BigInt(0)) {
    notes.push("No creator-owned principal or surplus was available to move.");
  }
  if (leftoverPrincipal > BigInt(0)) {
    notes.push("Other sponsors still hold principal on the old campaign.");
  }
  if (leftoverAllocated > BigInt(0)) {
    notes.push("Unpaid ballot claims remain on the old campaign.");
  }

  return {
    principalMoved,
    yieldMoved,
    leftoverPrincipal,
    leftoverAllocated,
    notes,
  };
}
