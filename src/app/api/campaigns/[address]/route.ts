import { NextResponse } from "next/server";
import { createPublicClient, http, isAddress } from "viem";
import { campaignAbi } from "@/lib/campaigns/abi";
import { isDatabaseConfigured } from "@/lib/db";
import { getAppChain } from "@/lib/web3/chains";
import {
  getCampaignMeta,
  upsertCampaignMeta,
} from "@/lib/storage/campaigns";
import { addressesEqual, normalizeAddress } from "@/lib/storage/addresses";
import {
  assertSignerMatches,
  buildCampaignMetaMessage,
  verifyWalletSignature,
} from "@/lib/storage/wallet-auth";
import {
  GoogleAuthError,
  requireGmailLinkedWallet,
} from "@/lib/auth/google-session";

type Ctx = { params: Promise<{ address: string }> };

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function parseChainId(raw: string | null): number {
  if (!raw) return getAppChain().id;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error("Invalid chainId");
  }
  return n;
}

async function readOnChainCreator(
  chainId: number,
  campaign: `0x${string}`,
): Promise<`0x${string}`> {
  const rpc =
    chainId === 31611
      ? process.env.NEXT_PUBLIC_MEZO_TESTNET_RPC_HTTP?.trim() ||
        "https://rpc.test.mezo.org"
      : process.env.NEXT_PUBLIC_MEZO_MAINNET_RPC_HTTP?.trim() ||
        "https://rpc-internal.mezo.org";

  const client = createPublicClient({
    transport: http(rpc),
  });

  const creator = await client.readContract({
    address: campaign,
    abi: campaignAbi,
    functionName: "creator",
  });
  return normalizeAddress(creator as string);
}

function serializeCampaign(
  campaign: NonNullable<Awaited<ReturnType<typeof getCampaignMeta>>>,
) {
  return {
    ...campaign,
    fundsUpdatedAt: campaign.fundsUpdatedAt?.toISOString() ?? null,
    createdAt: campaign.createdAt.toISOString(),
    updatedAt: campaign.updatedAt.toISOString(),
  };
}

export async function GET(request: Request, ctx: Ctx) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ configured: false, campaign: null });
    }
    const { address } = await ctx.params;
    if (!isAddress(address)) return jsonError("Invalid campaign address", 400);
    const chainId = parseChainId(
      new URL(request.url).searchParams.get("chainId"),
    );
    const campaign = await getCampaignMeta(chainId, address);
    return NextResponse.json({
      configured: true,
      campaign: campaign ? serializeCampaign(campaign) : null,
    });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to load campaign meta",
      500,
    );
  }
}

export async function PUT(request: Request, ctx: Ctx) {
  try {
    if (!isDatabaseConfigured()) {
      return jsonError("DATABASE_URL is not configured", 503);
    }
    const { address } = await ctx.params;
    if (!isAddress(address)) return jsonError("Invalid campaign address", 400);

    const body = (await request.json()) as {
      chainId?: number;
      name?: string;
      description?: string;
      marketKey?: string | null;
      migratedTo?: string | null;
      migratedFrom?: string | null;
      migrationNotice?: string | null;
      at?: string;
      address?: string;
      signature?: `0x${string}`;
      message?: string;
    };

    const chainId = body.chainId ?? getAppChain().id;
    const name = body.name?.trim() ?? "";
    const description = body.description?.trim() ?? "";
    if (!name) return jsonError("name is required", 400);
    if (!body.address || !body.signature || !body.message || !body.at) {
      return jsonError("Wallet signature is required", 400);
    }

    const hasMigration =
      body.migratedTo !== undefined ||
      body.migratedFrom !== undefined ||
      body.migrationNotice !== undefined;
    if (body.migratedTo && !isAddress(body.migratedTo)) {
      return jsonError("Invalid migratedTo address", 400);
    }
    if (body.migratedFrom && !isAddress(body.migratedFrom)) {
      return jsonError("Invalid migratedFrom address", 400);
    }
    const migrationNotice = body.migrationNotice?.trim() ?? "";
    if (migrationNotice.length > 500) {
      return jsonError("migrationNotice is too long", 400);
    }

    const expectedMessage = buildCampaignMetaMessage({
      chainId,
      campaign: address,
      name,
      description,
      at: body.at,
      ...(hasMigration
        ? {
            migratedTo: body.migratedTo ?? null,
            migratedFrom: body.migratedFrom ?? null,
            migrationNotice: migrationNotice || null,
          }
        : {}),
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

    await requireGmailLinkedWallet(signer);

    const campaignAddr = normalizeAddress(address);
    const onChainCreator = await readOnChainCreator(chainId, campaignAddr);
    assertSignerMatches(signer, onChainCreator, "Campaign metadata");

    const existing = await getCampaignMeta(chainId, campaignAddr);
    if (
      existing?.creator &&
      !addressesEqual(existing.creator, onChainCreator)
    ) {
      return jsonError("Linked create-event creator mismatch", 409);
    }

    // Off-chain fields only; creator/id20/gauge come from idx_campaign_created.
    const campaign = await upsertCampaignMeta({
      chainId,
      address: campaignAddr,
      name,
      description,
      marketKey: body.marketKey ?? null,
      ...(hasMigration
        ? {
            migratedTo: body.migratedTo ?? null,
            migratedFrom: body.migratedFrom ?? null,
            migrationNotice: migrationNotice || null,
          }
        : {}),
    });

    return NextResponse.json({ campaign: serializeCampaign(campaign) });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to save campaign meta";
    if (error instanceof GoogleAuthError) {
      return jsonError(error.message, error.status);
    }
    const status = /signature|must be signed|Invalid/i.test(message)
      ? 401
      : /Gmail|Google/i.test(message)
        ? 403
        : 500;
    return jsonError(message, status);
  }
}
