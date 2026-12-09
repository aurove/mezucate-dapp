import { getAddress, isAddress, type Address } from "viem";

export function normalizeAddress(value: string): Address {
  if (!isAddress(value)) {
    throw new Error(`Invalid address: ${value}`);
  }
  return getAddress(value);
}

export function storageAddressKey(value: string): string {
  return normalizeAddress(value).toLowerCase();
}

export function addressesEqual(a: string, b: string): boolean {
  try {
    return storageAddressKey(a) === storageAddressKey(b);
  } catch {
    return false;
  }
}
