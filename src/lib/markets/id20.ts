import type { Address } from "viem";
import { resolveAppChainEnv, type AppChainEnv } from "@/lib/web3/chains";

export type Id20Market = {
  key: "avBTCm" | "avMEZOm";
  label: string;
  id20: Address;
  gauge: Address;
};

const MARKETS: Record<AppChainEnv, Id20Market[]> = {
  testnet: [
    {
      key: "avBTCm",
      label: "avBTCm · BTC Earn",
      id20: "0xf2aeB53d71CD541EFeaA37788F0841D7d21612F9",
      gauge: "0xA283116a40ea16389EDe116Ea6E7B45965eAd00B",
    },
    {
      key: "avMEZOm",
      label: "avMEZOm · MEZO Earn",
      id20: "0x0aeDdEaB271Bc032d6758c34Dc8356632D6F812e",
      gauge: "0xd7611077D3C6434a0C219bE60f2d922a949044c7",
    },
  ],
  mainnet: [
    {
      key: "avBTCm",
      label: "avBTCm · BTC Earn",
      id20: "0xf333171788dE7005695b2E8FB9cAE97Ba9c4dD7a",
      gauge: "0xA01D63da69A946747a0065bDaEa8c5f6ac4E6fdf",
    },
    {
      key: "avMEZOm",
      label: "avMEZOm · MEZO Earn",
      id20: "0xb894b11A78B762c82Cb095148F5BC11DC93C3560",
      gauge: "0xB50A13B20bBCC48D28fb728961B79334b8527aBD",
    },
  ],
};

export function getId20Markets(env = resolveAppChainEnv()): Id20Market[] {
  return MARKETS[env];
}

export function getId20Market(
  key: Id20Market["key"],
  env = resolveAppChainEnv(),
): Id20Market {
  const market = MARKETS[env].find((m) => m.key === key);
  if (!market) throw new Error(`Unknown Id20 market ${key}`);
  return market;
}
