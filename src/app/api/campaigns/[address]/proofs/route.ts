import { getBlockchainSeconds } from "@/lib/web3/blockchain-time";
import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { currentEpoch } from "@/lib/epochs";
import { isDatabaseConfigured } from "@/lib/db";
import { getAppChain } from "@/lib/web3/chains";
import {
  getContributorProofForEpoch,
  insertContributionProof,
  isIndexedCampaign,
  listContributionProofs,
} from "@/lib/storage/campaigns";
import { assertContributorDiscordEligibleForProofs } from "@/lib/storage/matchbox-profiles";
import { isMatchboxProofGateEnabled } from "@/lib/storage/matchbox-proof-gate";
import {
  buildContributionProofMessage,
  verifyWalletSignature,
} from "@/lib/storage/wallet-auth";

type Ctx = { params: Promise<{ address: string }> };

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function parseChainId(raw: string | null | undefined): number {
  if (raw == null || raw === "") return getAppChain().id;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error("Invalid chainId");
  return n;
}

export async function GET(request: Request, ctx: Ctx) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({
        configured: false,
        epoch: currentEpoch(await getBlockchainSeconds()),
        proofs: [],
        matchboxProofGate: isMatchboxProofGateEnabled(),
      });
    }
    const { address } = await ctx.params;
    if (!isAddress(address)) return jsonError("Invalid campaign address", 400);

    const url = new URL(request.url);
    const chainId = parseChainId(url.searchParams.get("chainId"));
    const epochRaw = url.searchParams.get("epoch");
    const epoch =
      epochRaw == null || epochRaw === ""
        ? undefined
        : Number(epochRaw);
    if (epoch != null && (!Number.isInteger(epoch) || epoch < 0)) {
      return jsonError("Invalid epoch", 400);
    }

    const proofs = await listContributionProofs({
      chainId,
      campaign: address,
      epoch,
    });

    return NextResponse.json({
      configured: true,
      epoch: currentEpoch(await getBlockchainSeconds()),
      proofs,
      matchboxProofGate: isMatchboxProofGateEnabled(),
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to load proofs",
      500,
    );
  }
}

export async function POST(request: Request, ctx: Ctx) {
  try {
    if (!isDatabaseConfigured()) {
      return jsonError("DATABASE_URL is not configured", 503);
    }
    const { address } = await ctx.params;
    if (!isAddress(address)) return jsonError("Invalid campaign address", 400);

    const body = (await request.json()) as {
      chainId?: number;
      epoch?: number;
      title?: string;
      summary?: string;
      proofUrl?: string | null;
      proofText?: string | null;
      at?: string;
      address?: string;
      signature?: `0x${string}`;
      message?: string;
    };

    const appChainId = getAppChain().id;
    if (body.chainId != null && body.chainId !== appChainId) {
      return jsonError("chainId must match the app chain", 400);
    }
    const chainId = appChainId;
    if (!(await isIndexedCampaign(chainId, address))) {
      return jsonError("Campaign not found", 404);
    }
    const activeEpoch = currentEpoch(await getBlockchainSeconds());
    const epoch = body.epoch ?? activeEpoch;
    const title = body.title?.trim() ?? "";
    const summary = body.summary?.trim() ?? "";
    const proofUrl = body.proofUrl?.trim() ?? "";
    const proofText = body.proofText?.trim() ?? "";

    if (!title) return jsonError("title is required", 400);
    if (!proofUrl && !proofText) {
      return jsonError("Provide a proof URL and/or proof text", 400);
    }
    if (!Number.isInteger(epoch) || epoch < 0) {
      return jsonError("Invalid epoch", 400);
    }
    if (epoch !== activeEpoch) {
      return jsonError(
        `Proofs can only be submitted for the current epoch (${activeEpoch})`,
        400,
      );
    }
    if (!body.address || !body.signature || !body.message || !body.at) {
      return jsonError("Wallet signature is required", 400);
    }

    const expectedMessage = buildContributionProofMessage({
      chainId,
      campaign: address,
      epoch,
      title,
      summary,
      proofUrl,
      proofText,
      at: body.at,
    });
    if (body.message !== expectedMessage) {
      return jsonError("Signed message does not match payload", 400);
    }

    const signer = await verifyWalletSignature({
      address: body.address,
      signature: body.signature,
      message: body.message,
      chainId,
    });

    // Optional Matchbox Discord gate (`MATCHBOX_PROOF_GATE`, server-only).
    await assertContributorDiscordEligibleForProofs(signer);

    const existing = await getContributorProofForEpoch({
      chainId,
      campaign: address,
      contributor: signer,
      epoch,
    });
    if (existing) {
      return jsonError(
        `Already submitted a contribution proof for epoch ${epoch}`,
        409,
      );
    }

    const proof = await insertContributionProof({
      chainId,
      campaign: address,
      contributor: signer,
      epoch,
      title,
      summary,
      proofUrl: proofUrl || null,
      proofText: proofText || null,
    });

    return NextResponse.json({ proof }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to submit proof";
    const status = /Already submitted/i.test(message)
      ? 409
      : /Link Matchbox|Mezo Discord|discord:id|discord:membership|Connect the wallet linked/i.test(
            message,
          )
        ? 403
        : /signature|Invalid/i.test(message)
          ? 401
          : 500;
    return jsonError(message, status);
  }
}
