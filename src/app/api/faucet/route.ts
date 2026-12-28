import { NextResponse } from "next/server";
import {
  createPublicClient,
  createWalletClient,
  http,
  parseEther,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { isDatabaseConfigured } from "@/lib/db";
import {
  GoogleAuthError,
  requireGmailLinkedWallet,
  requireGoogleUser,
} from "@/lib/auth/google-session";
import {
  FAUCET_COOLDOWN_MS,
  FAUCET_DRIP_BTC,
  faucetPrivateKey,
  isFaucetEnabled,
} from "@/lib/faucet/config";
import {
  getFaucetClaim,
  getGoogleLinkByUser,
  recordFaucetTx,
  releaseFaucetClaim,
  reserveFaucetClaim,
} from "@/lib/storage/google-links";
import { getAppChain, mezoTestnetChain } from "@/lib/web3/chains";

function jsonError(message: string, status: number, extra?: object) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

export async function GET() {
  const enabled = isFaucetEnabled();
  if (!enabled) {
    return NextResponse.json({
      enabled: false,
      amountBtc: FAUCET_DRIP_BTC,
      nextEligibleAt: null,
    });
  }

  try {
    const user = await requireGoogleUser();
    if (!isDatabaseConfigured()) {
      return jsonError("DATABASE_URL is not configured", 503);
    }
    const claim = await getFaucetClaim(user.id);
    return NextResponse.json({
      enabled: true,
      amountBtc: FAUCET_DRIP_BTC,
      nextEligibleAt: claim?.nextEligibleAt.toISOString() ?? null,
      lastTxHash: claim?.txHash ?? null,
    });
  } catch (error) {
    if (error instanceof GoogleAuthError) {
      return NextResponse.json({
        enabled: true,
        amountBtc: FAUCET_DRIP_BTC,
        nextEligibleAt: null,
        signedIn: false,
      });
    }
    return jsonError(
      error instanceof Error ? error.message : "Failed to load faucet",
      500,
    );
  }
}

export async function POST() {
  try {
    if (!isFaucetEnabled()) {
      return jsonError("Faucet is not available", 404);
    }
    if (getAppChain().id !== mezoTestnetChain.id) {
      return jsonError("Faucet is testnet only", 403);
    }
    if (!isDatabaseConfigured()) {
      return jsonError("DATABASE_URL is not configured", 503);
    }

    const user = await requireGoogleUser();
    const link = await getGoogleLinkByUser(user.id);
    if (!link) {
      return jsonError("Link a wallet to your Gmail account first", 403);
    }
    await requireGmailLinkedWallet(link.walletAddress);

    const now = new Date();
    const previous = await getFaucetClaim(user.id);
    const reserved = await reserveFaucetClaim({
      userId: user.id,
      walletAddress: link.walletAddress,
      now,
      nextEligibleAt: new Date(now.getTime() + FAUCET_COOLDOWN_MS),
    });
    if (!reserved.reserved) {
      return jsonError("Faucet cooldown is still active", 429, {
        nextEligibleAt: reserved.claim.nextEligibleAt.toISOString(),
      });
    }

    const key = faucetPrivateKey();
    if (!key) {
      await releaseFaucetClaim(user.id, previous);
      return jsonError("Faucet is not available", 404);
    }

    try {
      const account = privateKeyToAccount(key);
      const chain = mezoTestnetChain;
      const rpc =
        process.env.NEXT_PUBLIC_MEZO_TESTNET_RPC_HTTP?.trim() ||
        chain.rpcUrls.default.http[0];
      const transport = http(rpc);
      const walletClient = createWalletClient({
        account,
        chain,
        transport,
      });
      const publicClient = createPublicClient({ chain, transport });
      const rpcChainId = await publicClient.getChainId();
      if (rpcChainId !== mezoTestnetChain.id) {
        throw new Error("Faucet is testnet only");
      }
      const hash = await walletClient.sendTransaction({
        to: link.walletAddress as `0x${string}`,
        value: parseEther(FAUCET_DRIP_BTC),
      });
      await publicClient.waitForTransactionReceipt({ hash });
      await recordFaucetTx(user.id, hash);

      return NextResponse.json({
        ok: true,
        txHash: hash,
        amountBtc: FAUCET_DRIP_BTC,
        wallet: link.walletAddress,
        nextEligibleAt: reserved.claim.nextEligibleAt.toISOString(),
      });
    } catch (error) {
      await releaseFaucetClaim(user.id, previous);
      throw error;
    }
  } catch (error) {
    if (error instanceof GoogleAuthError) {
      return jsonError(error.message, error.status);
    }
    return jsonError(
      error instanceof Error ? error.message : "Faucet request failed",
      500,
    );
  }
}
