/**
 * Parity check: @openzeppelin/merkle-tree leaf encoding matches Campaign.sol
 * double-hash (index, account, amount).
 *
 * Run: node scripts/merkle-leaf-parity.mjs
 */
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import {
  encodeAbiParameters,
  getAddress,
  keccak256,
  parseAbiParameters,
} from "viem";

const account = getAddress("0x00000000000000000000000000000000000000bb");
const index = 0;
const amount = 40n * 10n ** 18n;

const tree = StandardMerkleTree.of(
  [[String(index), account, amount.toString()]],
  ["uint256", "address", "uint256"],
);

const ozLeaf = tree.leafHash([String(index), account, amount.toString()]);

const inner = keccak256(
  encodeAbiParameters(parseAbiParameters("uint256, address, uint256"), [
    BigInt(index),
    account,
    amount,
  ]),
);
const solidityLeaf = keccak256(inner);

if (ozLeaf.toLowerCase() !== solidityLeaf.toLowerCase()) {
  console.error("FAIL leaf mismatch", { ozLeaf, solidityLeaf });
  process.exit(1);
}

console.log("OK leaf parity", ozLeaf);
console.log("root", tree.root);
