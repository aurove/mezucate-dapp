import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { getSessionSecret } from "./config";
import type { AuthSessionPayload, MatchboxUser } from "./types";
import {
  clearSessionCookie,
  readSessionCookie,
  setSessionCookie,
} from "./cookies";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // align with refresh token lifetime
const ACCESS_SKEW_MS = 60_000;

/** A256GCM needs a 256-bit key — SHA-256 the configured secret. */
function secretKey() {
  return createHash("sha256").update(getSessionSecret()).digest();
}

function trySecretKey() {
  try {
    return secretKey();
  } catch {
    return null;
  }
}

export async function sealSession(payload: AuthSessionPayload) {
  return new EncryptJWT({ ...payload })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .encrypt(secretKey());
}

export async function unsealSession(
  token: string,
): Promise<AuthSessionPayload | null> {
  const key = trySecretKey();
  if (!key) return null;
  try {
    const { payload } = await jwtDecrypt(token, key);
    if (
      !payload ||
      typeof payload !== "object" ||
      !("user" in payload) ||
      !("accessToken" in payload)
    ) {
      return null;
    }
    return payload as unknown as AuthSessionPayload;
  } catch {
    return null;
  }
}

export function claimsToUser(claims: {
  sub: string;
  wallet_address?: string;
  wallet_network?: "mezo" | "mezo-testnet";
  discord_id?: string;
  discord_username?: string;
  discord_display_name?: string | null;
  discord_avatar_url?: string | null;
  discord_joined_at?: string | null;
}): MatchboxUser {
  return {
    sub: claims.sub,
    walletAddress: claims.wallet_address ?? null,
    walletNetwork: claims.wallet_network ?? null,
    discordId: claims.discord_id ?? null,
    discordUsername: claims.discord_username ?? null,
    discordDisplayName: claims.discord_display_name ?? null,
    discordAvatarUrl: claims.discord_avatar_url ?? null,
    discordJoinedAt: claims.discord_joined_at ?? null,
  };
}

export function accessTokenNeedsRefresh(session: AuthSessionPayload, now = Date.now()) {
  return session.accessTokenExpiresAt - now <= ACCESS_SKEW_MS;
}

export async function persistSession(payload: AuthSessionPayload) {
  const sealed = await sealSession(payload);
  await setSessionCookie(sealed, SESSION_TTL_SECONDS);
}

export async function loadSession(): Promise<AuthSessionPayload | null> {
  const raw = await readSessionCookie();
  if (!raw) return null;
  return unsealSession(raw);
}

export async function destroySession() {
  await clearSessionCookie();
}
