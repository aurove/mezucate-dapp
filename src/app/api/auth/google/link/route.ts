import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { isDatabaseConfigured } from "@/lib/db";
import {
  GoogleAuthError,
  requireGoogleUser,
} from "@/lib/auth/google-session";
import {
  deleteGoogleWalletLink,
  getGoogleLinkByWallet,
  upsertGoogleWalletLink,
} from "@/lib/storage/google-links";
import {
  assertSignedAtFresh,
  verifyWalletSignature,
} from "@/lib/storage/wallet-auth";
import { getAppChain } from "@/lib/web3/chains";
import { normalizeAddress } from "@/lib/storage/addresses";

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export function buildGoogleLinkMessage(input: {
  chainId: number;
  wallet: string;
  email: string;
  at: string;
}) {
  return [
    "Mezucate Google wallet link",
    `Chain: ${input.chainId}`,
    `Wallet: ${normalizeAddress(input.wallet)}`,
    `Email: ${input.email.trim().toLowerCase()}`,
    `At: ${input.at}`,
  ].join("\n");
}

export async function POST(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return jsonError("DATABASE_URL is not configured", 503);
    }
    const user = await requireGoogleUser();
    const body = (await request.json()) as {
      chainId?: number;
      address?: string;
      signature?: `0x${string}`;
      message?: string;
      at?: string;
    };
    const chainId = body.chainId ?? getAppChain().id;
    if (!body.address || !isAddress(body.address)) {
      return jsonError("Wallet address is required", 400);
    }
    if (!body.signature || !body.message || !body.at) {
      return jsonError("Wallet signature is required", 400);
    }

    await assertSignedAtFresh(body.at);
    const email = user.email!.trim().toLowerCase();
    const expected = buildGoogleLinkMessage({
      chainId,
      wallet: body.address,
      email,
      at: body.at,
    });
    if (body.message !== expected) {
      return jsonError("Signed message does not match payload", 400);
    }

    const signer = await verifyWalletSignature({
      address: body.address,
      signature: body.signature,
      message: body.message,
      chainId,
    });

    const existingWallet = await getGoogleLinkByWallet(signer);
    if (existingWallet && existingWallet.userId !== user.id) {
      return jsonError("This wallet is already linked to another Gmail account", 409);
    }

    const link = await upsertGoogleWalletLink({
      userId: user.id,
      email,
      walletAddress: signer,
    });

    return NextResponse.json({
      linkedWallet: link.walletAddress,
      email: link.email,
    });
  } catch (error) {
    if (error instanceof GoogleAuthError) {
      return jsonError(error.message, error.status);
    }
    const message =
      error instanceof Error ? error.message : "Failed to link wallet";
    const status = /already linked|duplicate|unique/i.test(message)
      ? 409
      : /signature|Invalid|fresh/i.test(message)
        ? 401
        : 500;
    return jsonError(
      status === 409
        ? "This wallet or Gmail account is already linked"
        : message,
      status,
    );
  }
}

export async function DELETE() {
  try {
    const user = await requireGoogleUser();
    await deleteGoogleWalletLink(user.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof GoogleAuthError) {
      return jsonError(error.message, error.status);
    }
    return jsonError(
      error instanceof Error ? error.message : "Failed to unlink wallet",
      500,
    );
  }
}
