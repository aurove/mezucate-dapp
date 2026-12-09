export function shortAddress(address: string, lead = 6, trail = 4) {
  if (address.length <= lead + trail + 1) return address;
  return `${address.slice(0, lead)}…${address.slice(-trail)}`;
}

export function addressesMatch(a: string | null | undefined, b: string | null | undefined) {
  if (!a || !b) return false;
  return a.toLowerCase() === b.toLowerCase();
}
