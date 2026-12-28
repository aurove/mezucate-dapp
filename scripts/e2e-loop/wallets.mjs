import { mnemonicToAccount } from "viem/accounts";
import { ANVIL_MNEMONIC } from "./lib.mjs";

function wallet(index, role, label) {
  const account = mnemonicToAccount(ANVIL_MNEMONIC, { addressIndex: index });
  return {
    index,
    role,
    label,
    address: account.address,
    privateKey: account.getHdKey().privateKey
      ? `0x${Buffer.from(account.getHdKey().privateKey).toString("hex")}`
      : null,
    account,
  };
}

/** Anvil accounts 1–9. Account 0 stays the fork funder / ops signer. */
export const WALLETS = [
  wallet(1, "creator", "Creator A"),
  wallet(4, "creator", "Creator B"),
  wallet(5, "creator", "Creator C"),
  wallet(2, "sponsor", "Sponsor A"),
  wallet(6, "sponsor", "Sponsor B"),
  wallet(2, "donor", "Donor A"),
  wallet(7, "donor", "Donor B"),
  wallet(3, "contributor", "Contributor A"),
  wallet(8, "contributor", "Contributor B"),
  wallet(9, "contributor", "Contributor C"),
];

export const FUNDER = wallet(0, "funder", "Anvil 0");

export function walletsByRole(role) {
  return WALLETS.filter((w) => w.role === role);
}

export function uniqueWallets() {
  const seen = new Set();
  const out = [FUNDER];
  for (const wallet of WALLETS) {
    const key = wallet.address.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(wallet);
  }
  return out;
}

export function namedPickerLabel(wallet) {
  if (wallet.address.toLowerCase() === "0x70997970c51812dc3a010c7d01b50e0d17dc79c8") {
    return "Creator";
  }
  if (wallet.address.toLowerCase() === "0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc") {
    return "Donor";
  }
  if (wallet.address.toLowerCase() === "0x90f79bf6eb2c4f870365e785982e1f101e93b906") {
    return "Recipient";
  }
  return null;
}
