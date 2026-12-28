import { NextResponse } from "next/server";
import { createPublicClient, getAddress, http, isAddress, isHex, type Address, type Hex } from "viem";
import { campaignAbi } from "@/lib/campaigns/abi";
import { verifyRewardLeaf } from "@/lib/merkle";
import {
  isMerkleStorageConfigured,
  listAllocationRounds,
  upsertAllocationRound,
} from "@/lib/storage/merkle";
import { normalizeAddress } from "@/lib/storage/addresses";
import {
  assertSignedAtFresh,
  assertSignerMatches,
  buildMerkleRoundMessage,
  verifyWalletSignature,
} from "@/lib/storage/wallet-auth";
import { mezoMainnetChain, mezoTestnetChain } from "@/lib/web3/chains";

type Ctx = { params: Promise<{ address: string }> };

function parseChainId(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  return n;
}

function publicClientForChain(chainId: number) {
  const chain = chainId === mezoMainnetChain.id ? mezoMainnetChain : mezoTestnetChain;
  const rpc =
    chainId === 31611
      ? process.env.NEXT_PUBLIC_MEZO_TESTNET_RPC_HTTP?.trim() ||
        "https://rpc.test.mezo.org"
      : process.env.NEXT_PUBLIC_MEZO_MAINNET_RPC_HTTP?.trim() ||
        "https://rpc-internal.mezo.org";
  return createPublicClient({
    chain,
    transport: http(rpc),
  });
}

export async function GET(req: Request, ctx: Ctx) {
  if (!isMerkleStorageConfigured()) {
    return NextResponse.json({ configured: false, rounds: [] });
  }
  const { address } = await ctx.params;
  if (!isAddress(address)) {
    return NextResponse.json({ error: "Invalid campaign address" }, { status: 400 });
  }
  const url = new URL(req.url);
  const chainId = parseChainId(url.searchParams.get("chainId"));
  if (chainId == null) {
    return NextResponse.json({ error: "chainId required" }, { status: 400 });
  }

  const rounds = await listAllocationRounds(chainId, getAddress(address));
  return NextResponse.json({ configured: true, rounds });
}

/**
 * Persist a published Merkle round + leaves after on-chain publishMerkleRound.
 * Creator-signed; server re-reads the on-chain round root/total before writing.
 */
export async function POST(req: Request, ctx: Ctx) {
  if (!isMerkleStorageConfigured()) {
    return NextResponse.json(
      { error: "DATABASE_URL is not configured" },
      { status: 503 },
    );
  }
  const { address } = await ctx.params;
  if (!isAddress(address)) {
    return NextResponse.json({ error: "Invalid campaign address" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  const b = body as Record<string, unknown>;
  const chainId = parseChainId(b.chainId);
  if (chainId == null) {
    return NextResponse.json({ error: "chainId required" }, { status: 400 });
  }
  if (typeof b.roundId !== "string" && typeof b.roundId !== "number") {
    return NextResponse.json({ error: "roundId required" }, { status: 400 });
  }
  if (typeof b.root !== "string" || !isHex(b.root) || b.root.length !== 66) {
    return NextResponse.json({ error: "root must be bytes32 hex" }, { status: 400 });
  }
  if (typeof b.total !== "string" || !/^\d+$/.test(b.total)) {
    return NextResponse.json({ error: "total must be decimal string" }, { status: 400 });
  }
  if (!Array.isArray(b.leaves) || b.leaves.length === 0) {
    return NextResponse.json({ error: "leaves required" }, { status: 400 });
  }
  if (
    typeof b.address !== "string" ||
    typeof b.signature !== "string" ||
    typeof b.message !== "string" ||
    typeof b.at !== "string"
  ) {
    return NextResponse.json({ error: "Wallet signature is required" }, { status: 400 });
  }

  const roundId = String(b.roundId);
  const expectedMessage = buildMerkleRoundMessage({
    chainId,
    campaign: address,
    roundId,
    root: b.root,
    total: b.total,
    at: b.at,
  });
  if (b.message !== expectedMessage) {
    return NextResponse.json({ error: "Signed message does not match payload" }, { status: 400 });
  }

  try {
    await assertSignedAtFresh(b.at);
    const signer = await verifyWalletSignature({
      address: b.address,
      signature: b.signature as Hex,
      message: b.message,
      chainId,
    });

    const client = publicClientForChain(chainId);
    const campaign = getAddress(address);
    const creator = (await client.readContract({
      address: campaign,
      abi: campaignAbi,
      functionName: "creator",
    })) as Address;
    assertSignerMatches(signer, creator, "Merkle round");

    const onChain = (await client.readContract({
      address: campaign,
      abi: campaignAbi,
      functionName: "merkleRounds",
      args: [BigInt(roundId)],
    })) as readonly [Hex, bigint, bigint, boolean];
    const [onChainRoot, onChainTotal, , active] = onChain;
    if (!active) {
      return NextResponse.json({ error: "Merkle round is not active on-chain" }, { status: 409 });
    }
    if (onChainRoot.toLowerCase() !== b.root.toLowerCase()) {
      return NextResponse.json({ error: "Root does not match on-chain round" }, { status: 409 });
    }
    if (onChainTotal.toString() !== b.total) {
      return NextResponse.json({ error: "Total does not match on-chain round" }, { status: 409 });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    const status = /signature|must be signed|expired|Invalid/i.test(message) ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }

  const leaves: Array<{
    index: number;
    account: Address;
    amount: string;
    proof: Hex[];
  }> = [];
  const seenIndexes = new Set<number>();
  let leafSum = BigInt(0);
  for (const raw of b.leaves) {
    if (!raw || typeof raw !== "object") {
      return NextResponse.json({ error: "invalid leaf" }, { status: 400 });
    }
    const leaf = raw as Record<string, unknown>;
    if (typeof leaf.index !== "number" || leaf.index < 0 || !Number.isInteger(leaf.index)) {
      return NextResponse.json({ error: "leaf.index invalid" }, { status: 400 });
    }
    if (seenIndexes.has(leaf.index)) {
      return NextResponse.json({ error: "duplicate leaf.index" }, { status: 400 });
    }
    seenIndexes.add(leaf.index);
    if (typeof leaf.account !== "string" || !isAddress(leaf.account)) {
      return NextResponse.json({ error: "leaf.account invalid" }, { status: 400 });
    }
    if (typeof leaf.amount !== "string" || !/^\d+$/.test(leaf.amount) || leaf.amount === "0") {
      return NextResponse.json({ error: "leaf.amount invalid" }, { status: 400 });
    }
    if (!Array.isArray(leaf.proof) || !leaf.proof.every((p) => typeof p === "string" && isHex(p))) {
      return NextResponse.json({ error: "leaf.proof invalid" }, { status: 400 });
    }
    const parsed = {
      index: leaf.index,
      account: getAddress(leaf.account),
      amount: leaf.amount,
      proof: leaf.proof as Hex[],
    };
    if (!verifyRewardLeaf(b.root as Hex, parsed)) {
      return NextResponse.json(
        { error: `leaf ${leaf.index} proof does not match root` },
        { status: 400 },
      );
    }
    leafSum += BigInt(leaf.amount);
    leaves.push(parsed);
  }
  if (leafSum.toString() !== b.total) {
    return NextResponse.json({ error: "Leaf amounts must sum to total" }, { status: 400 });
  }

  const epoch =
    typeof b.epoch === "number" && Number.isSafeInteger(b.epoch) ? b.epoch : null;
  const txHash =
    typeof b.txHash === "string" && isHex(b.txHash) ? (b.txHash as Hex) : null;

  const round = await upsertAllocationRound({
    chainId,
    campaign: getAddress(address),
    roundId,
    epoch,
    root: b.root as Hex,
    total: b.total,
    txHash,
    treeDump: b.treeDump ?? null,
    leaves,
  });

  return NextResponse.json({ configured: true, round, campaign: normalizeAddress(address) });
}
