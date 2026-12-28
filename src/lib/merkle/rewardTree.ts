/**
 * Off-chain Merkle tree for Campaign.publishMerkleRound / settleMerkle.
 * Leaf encoding matches OpenZeppelin StandardMerkleTree:
 *   ["uint256", "address", "uint256"] → (index, account, amount)
 * On-chain: keccak256(bytes.concat(keccak256(abi.encode(index, account, amount))))
 */
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { getAddress, type Address, type Hex } from "viem";
import { MERKLE_MAX_SEATS } from "./config";

export const MERKLE_LEAF_TYPES = ["uint256", "address", "uint256"] as const;

export type RewardLeafInput = {
  account: Address;
  amount: bigint;
};

export type BuiltRewardLeaf = {
  index: number;
  account: Address;
  amount: string;
  proof: Hex[];
};

export type BuiltRewardTree = {
  root: Hex;
  total: string;
  leaves: BuiltRewardLeaf[];
  /** Dump for persistence / rebuild. */
  treeDump: ReturnType<StandardMerkleTree<string[]>["dump"]>;
};

/**
 * Build a StandardMerkleTree from reward entries.
 * Indices are assigned in input order (0..n-1).
 * Zero-amount entries are dropped. Duplicate accounts are rejected.
 * Optional `maxSeats` truncates the list (limited seats are off-chain only).
 */
export function buildRewardTree(
  entries: RewardLeafInput[],
  options?: { maxSeats?: number },
): BuiltRewardTree {
  const maxSeats = options?.maxSeats ?? MERKLE_MAX_SEATS;
  const seen = new Set<string>();
  const filtered: RewardLeafInput[] = [];

  for (const entry of entries) {
    if (entry.amount <= BigInt(0)) continue;
    const account = getAddress(entry.account);
    const key = account.toLowerCase();
    if (seen.has(key)) {
      throw new Error(`buildRewardTree: duplicate account ${account}`);
    }
    seen.add(key);
    filtered.push({ account, amount: entry.amount });
    if (filtered.length >= maxSeats) break;
  }

  if (filtered.length === 0) {
    throw new Error("buildRewardTree: need at least one nonzero leaf");
  }

  const values = filtered.map((e, index) => [
    index.toString(),
    e.account,
    e.amount.toString(),
  ]);

  const tree = StandardMerkleTree.of(values, [...MERKLE_LEAF_TYPES]);

  let total = BigInt(0);
  const leaves: BuiltRewardLeaf[] = [];
  for (const [i, v] of values.entries()) {
    const amount = BigInt(v[2]!);
    total += amount;
    leaves.push({
      index: i,
      account: getAddress(v[1]!),
      amount: amount.toString(),
      proof: tree.getProof(i) as Hex[],
    });
  }

  return {
    root: tree.root as Hex,
    total: total.toString(),
    leaves,
    treeDump: tree.dump(),
  };
}

export function getProofForAccount(
  treeDump: ReturnType<StandardMerkleTree<string[]>["dump"]>,
  account: Address,
): BuiltRewardLeaf | null {
  const tree = StandardMerkleTree.load(treeDump);
  const target = getAddress(account).toLowerCase();
  for (const [i, v] of tree.entries()) {
    if (String(v[1]).toLowerCase() === target) {
      return {
        index: i,
        account: getAddress(String(v[1])),
        amount: String(v[2]),
        proof: tree.getProof(i) as Hex[],
      };
    }
  }
  return null;
}

/** Double-hashed leaf bytes32 as Campaign.settleMerkle verifies (for tests/parity). */
export function leafHash(
  index: number,
  account: Address,
  amount: bigint,
): Hex {
  const tree = StandardMerkleTree.of(
    [[index.toString(), getAddress(account), amount.toString()]],
    [...MERKLE_LEAF_TYPES],
  );
  return tree.leafHash([
    index.toString(),
    getAddress(account),
    amount.toString(),
  ]) as Hex;
}

/** True when `proof` opens `(index, account, amount)` against `root`. */
export function verifyRewardLeaf(
  root: Hex,
  leaf: { index: number; account: Address; amount: string; proof: Hex[] },
): boolean {
  return StandardMerkleTree.verify(
    root,
    [...MERKLE_LEAF_TYPES],
    [leaf.index.toString(), getAddress(leaf.account), leaf.amount],
    leaf.proof,
  );
}
