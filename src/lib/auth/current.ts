import {
  OidcError,
  refreshTokens,
  verifyIdToken,
} from "@matchbox-dev/sdk/oidc";
import { getMatchboxConfig, requireMatchboxConfig } from "./config";
import { matchboxCredentials } from "./credentials";
import {
  accessTokenNeedsRefresh,
  claimsToUser,
  destroySession,
  loadSession,
  persistSession,
} from "./session";
import { isMatchboxProofGateEnabled } from "@/lib/storage/matchbox-proof-gate";
import type { AuthSessionPayload, PublicAuthSession } from "./types";

export type { AuthSessionPayload };

function toPublic(session: AuthSessionPayload | null): PublicAuthSession {
  const { configured } = getMatchboxConfig();
  return {
    authenticated: Boolean(session?.user),
    user: session?.user ?? null,
    configured,
    matchboxProofGate: isMatchboxProofGateEnabled(),
  };
}

/**
 * Load the sealed session, refreshing the Matchbox access token when near expiry.
 * Refresh tokens rotate — always persist the newest set.
 */
export async function getCurrentSession(options?: {
  refresh?: boolean;
}): Promise<AuthSessionPayload | null> {
  const session = await loadSession();
  if (!session) return null;

  const shouldRefresh =
    options?.refresh !== false &&
    Boolean(session.refreshToken) &&
    accessTokenNeedsRefresh(session);

  if (!shouldRefresh) return session;

  try {
    const config = requireMatchboxConfig();
    const tokens = await refreshTokens({
      ...matchboxCredentials(),
      refreshToken: session.refreshToken!,
    });

    let user = session.user;
    if (tokens.idToken) {
      const claims = await verifyIdToken(tokens.idToken, {
        clientId: config.clientId,
        nonce: null,
      });
      user = claimsToUser(claims);
    }

    const next: AuthSessionPayload = {
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken ?? session.refreshToken,
      accessTokenExpiresAt: Date.now() + tokens.expiresIn * 1000,
    };
    await persistSession(next);
    return next;
  } catch (error) {
    // invalid_grant / 401 after Discord unlink — clear local session
    if (
      error instanceof OidcError &&
      (error.status === 401 || error.error === "invalid_grant")
    ) {
      await destroySession();
      return null;
    }
    // Transient refresh failure: keep existing session until access expires
    if (!accessTokenNeedsRefresh(session, Date.now() + 5_000)) {
      return session;
    }
    return session;
  }
}

export async function getPublicSession(): Promise<PublicAuthSession> {
  try {
    const session = await getCurrentSession();
    return toPublic(session);
  } catch {
    return toPublic(null);
  }
}
