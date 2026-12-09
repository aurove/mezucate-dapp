import {
  type Address,
  type PublicClient,
  getAddress,
  parseAbiItem,
} from "viem";
import {
  getContractAddress,
  getContractDeploymentBlock,
} from "@/contracts";
import { getId20Markets } from "@/lib/markets/id20";
import { readCampaignLocalMeta } from "./meta";
import type { CreatedCampaign } from "./types";

const campaignCreatedEvent = parseAbiItem(
  "event CampaignCreated(address indexed campaign, address indexed id20, address indexed gauge, uint256 maxRecipients, address creator, bytes32 salt)",
);

const campaignReadAbi = [
  {
    type: "function",
    name: "totalPrincipal",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "allocatedYield",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "unallocatedYield",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
] as const;

function marketForId20(id20: Address) {
  const markets = getId20Markets();
  const match = markets.find(
    (m) => m.id20.toLowerCase() === id20.toLowerCase(),
  );
  return match
    ? { key: match.key, label: match.label }
    : { key: null as string | null, label: "Id20 market" };
}

export async function fetchCampaignsCreatedBy(
  publicClient: PublicClient,
  chainId: number,
  creator: Address,
): Promise<CreatedCampaign[]> {
  const factory = getContractAddress(chainId, "CampaignFactory");
  const fromBlock = getContractDeploymentBlock(chainId, "CampaignFactory");
  if (!factory || fromBlock == null) return [];

  const logs = await publicClient.getLogs({
    address: factory,
    event: campaignCreatedEvent,
    fromBlock: BigInt(fromBlock),
    toBlock: "latest",
  });

  const creatorLc = creator.toLowerCase();
  const owned = logs
    .map((log) => {
      const args = log.args as {
        campaign?: Address;
        id20?: Address;
        gauge?: Address;
        maxRecipients?: bigint;
        creator?: Address;
      };
      if (
        !args.campaign ||
        !args.id20 ||
        !args.gauge ||
        args.maxRecipients == null ||
        !args.creator
      ) {
        return null;
      }
      if (args.creator.toLowerCase() !== creatorLc) return null;
      return {
        address: getAddress(args.campaign),
        creator: getAddress(args.creator),
        id20: getAddress(args.id20),
        gauge: getAddress(args.gauge),
        maxRecipients: Number(args.maxRecipients),
        blockNumber: log.blockNumber ?? BigInt(0),
        transactionHash: log.transactionHash,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row != null);

  // Newest first
  owned.sort((a, b) => (a.blockNumber === b.blockNumber ? 0 : a.blockNumber > b.blockNumber ? -1 : 1));

  if (owned.length === 0) return [];

  const contracts = owned.flatMap((row) => [
    {
      address: row.address,
      abi: campaignReadAbi,
      functionName: "totalPrincipal" as const,
    },
    {
      address: row.address,
      abi: campaignReadAbi,
      functionName: "allocatedYield" as const,
    },
    {
      address: row.address,
      abi: campaignReadAbi,
      functionName: "unallocatedYield" as const,
    },
  ]);

  const results = await publicClient.multicall({
    contracts,
    allowFailure: true,
  });

  return owned.map((row, i) => {
    const base = i * 3;
    const totalPrincipal =
      results[base]?.status === "success"
        ? (results[base].result as bigint)
        : BigInt(0);
    const allocatedYield =
      results[base + 1]?.status === "success"
        ? (results[base + 1].result as bigint)
        : BigInt(0);
    const unallocatedYield =
      results[base + 2]?.status === "success"
        ? (results[base + 2].result as bigint)
        : BigInt(0);
    const market = marketForId20(row.id20);

    return {
      ...row,
      totalPrincipal,
      allocatedYield,
      unallocatedYield,
      marketLabel: market.label,
      marketKey: market.key,
      meta: readCampaignLocalMeta(row.address),
    } satisfies CreatedCampaign;
  });
}
