import { getAddress, type Address } from "viem";
import { resolveAppChainEnv, type AppChainEnv } from "@/lib/web3/chains";

export type MusdToken = {
  address: Address;
  symbol: "MUSD";
  decimals: 18;
};

const MUSD_BY_ENV: Record<AppChainEnv, Address> = {
  testnet: getAddress("0x118917a40FAF1CD7a13dB0Ef56C86De7973Ac503"),
  mainnet: getAddress("0xdD468A1DDc392dcdbEf6db6e34E89AA338F9F186"),
};

export function getMusdToken(env = resolveAppChainEnv()): MusdToken {
  return {
    address: MUSD_BY_ENV[env],
    symbol: "MUSD",
    decimals: 18,
  };
}
