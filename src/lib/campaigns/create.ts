import { decodeEventLog, type Address, type Log } from "viem";
import { getContractAbi } from "@/contracts";

export function factoryCreateTakesMaxRecipients(chainId: number): boolean {
  const abi = getContractAbi(chainId, "CampaignFactory");
  if (!abi) return true;
  const create = abi.find(
    (item) => item.type === "function" && item.name === "create",
  );
  if (!create || create.type !== "function") return true;
  return create.inputs.some((input) => input.name === "maxRecipients_");
}

export function parseCampaignCreated(
  logs: Log[],
  chainId: number,
): Address | null {
  const abi = getContractAbi(chainId, "CampaignFactory");
  if (!abi) return null;

  for (const log of logs) {
    try {
      const decoded = decodeEventLog({
        abi,
        data: log.data,
        topics: log.topics,
      });
      if (decoded.eventName !== "CampaignCreated") continue;
      const args = decoded.args as { campaign?: Address };
      if (args.campaign) return args.campaign;
    } catch {
      continue;
    }
  }
  return null;
}
