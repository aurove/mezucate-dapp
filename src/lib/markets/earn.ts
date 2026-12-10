import { getAddress, type Address, type Abi } from "viem";
import { resolveAppChainEnv, type AppChainEnv } from "@/lib/web3/chains";
import type { Id20Market } from "@/lib/markets/id20";

/** Mezo system BTC / MEZO ERC-20 (same addresses on testnet + mainnet). */
export const MEZO_BTC = getAddress("0x7b7C000000000000000000000000000000000000");
export const MEZO_MEZO = getAddress("0x7B7c000000000000000000000000000000000001");

const LEDGER_BY_ENV: Record<AppChainEnv, Address> = {
  testnet: getAddress("0xE276fB7B0376aBbb1a11B14f31E3773C331aE7D7"),
  mainnet: getAddress("0x0AF3601f0E15b8E33fEc660fBE515DDb6C54dD3c"),
};

/** Managed Earn tranche for each Id20 market (variant << 16 | epochs). */
export type EarnWrapMarket = {
  marketKey: Id20Market["key"];
  underlying: Address;
  underlyingSymbol: "BTC" | "MEZO";
  decimals: 18;
  variant: number;
  /** Managed epochs: BTC 4, MEZO 208. */
  epochs: bigint;
  trancheId: bigint;
};

const WRAP_BY_MARKET: Record<Id20Market["key"], EarnWrapMarket> = {
  avBTCm: {
    marketKey: "avBTCm",
    underlying: MEZO_BTC,
    underlyingSymbol: "BTC",
    decimals: 18,
    variant: 1,
    epochs: BigInt(4),
    trancheId: BigInt(65_540), // (1 << 16) | 4
  },
  avMEZOm: {
    marketKey: "avMEZOm",
    underlying: MEZO_MEZO,
    underlyingSymbol: "MEZO",
    decimals: 18,
    variant: 2,
    epochs: BigInt(208),
    trancheId: BigInt(131_280), // (2 << 16) | 208
  },
};

export function getLedgerAddress(env = resolveAppChainEnv()): Address {
  return LEDGER_BY_ENV[env];
}

export function getEarnWrapMarket(
  marketKey: Id20Market["key"],
): EarnWrapMarket {
  return WRAP_BY_MARKET[marketKey];
}

export function earnWrapMarketForDonateAsset(
  asset: "BTC" | "MEZO",
): EarnWrapMarket {
  return asset === "BTC" ? WRAP_BY_MARKET.avBTCm : WRAP_BY_MARKET.avMEZOm;
}

/** Minimal Ledger surface for deposit + wrap. */
export const ledgerEarnAbi = [
  {
    type: "function",
    name: "depositErc20",
    stateMutability: "nonpayable",
    inputs: [
      { name: "variant", type: "uint8" },
      { name: "epochs", type: "uint256" },
      { name: "amount", type: "uint256" },
      { name: "to", type: "address" },
    ],
    outputs: [
      { name: "trancheId", type: "uint256" },
      { name: "sharesOut", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "safeTransferFrom",
    stateMutability: "nonpayable",
    inputs: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "id", type: "uint256" },
      { name: "value", type: "uint256" },
      { name: "data", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [
      { name: "account", type: "address" },
      { name: "id", type: "uint256" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const satisfies Abi;
