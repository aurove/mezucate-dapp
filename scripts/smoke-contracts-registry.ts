/**
 * Smoke: missing / mainnet chain ids must not resolve testnet factory addresses.
 * Run from dapp: `pnpm exec tsx scripts/smoke-contracts-registry.ts`
 */
import {
  getContractAddress,
  getContractsByChainId,
} from "../src/contracts/shared";

const TESTNET = 31611;
const MAINNET = 31612;
const UNKNOWN = 999999;

const testnetFactory = getContractAddress(TESTNET, "CampaignFactory");
if (!testnetFactory) {
  throw new Error("expected testnet CampaignFactory address");
}

if (getContractAddress(MAINNET, "CampaignFactory") != null) {
  throw new Error("mainnet must not resolve a factory until registered");
}
if (getContractsByChainId(MAINNET) != null) {
  throw new Error("mainnet contracts map must be null");
}
if (getContractAddress(UNKNOWN, "CampaignFactory") != null) {
  throw new Error("unknown chain must not fall back to testnet");
}
if (getContractsByChainId(UNKNOWN) != null) {
  throw new Error("unknown chain map must be null");
}

console.log("ok: fail-closed registry", {
  testnetFactory,
  mainnet: getContractAddress(MAINNET, "CampaignFactory"),
  unknown: getContractAddress(UNKNOWN, "CampaignFactory"),
});
