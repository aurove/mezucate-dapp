import {
  OidcError,
  exchangeCode,
  fetchUserinfo,
  verifyIdToken,
} from "@matchbox-dev/sdk/oidc";
import { cookies } from "next/headers";
import { getMatchboxConfig, requireMatchboxConfig } from "@/lib/auth/config";
import { AUTH_COOKIE } from "@/lib/auth/cookies";
import { matchboxCredentials } from "@/lib/auth/credentials";
import {
  clearOAuthCookieNames,
  homeRedirect,
  redirectWithCookies,
} from "@/lib/auth/redirect";
import { claimsToUser, sealSession } from "@/lib/auth/session";
import { upsertMatchboxProfile } from "@/lib/storage/matchbox-profiles";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

function hintForOidcError(error: string, description: string | null) {
  if (error === "invalid_client" || /client/i.test(description ?? "")) {
    return `${description ?? error}. Matchbox apps start as confidential clients — either create a client secret and set MATCHBOX_CLIENT_SECRET on Vercel, or switch the app to Public · PKCE in Matchbox (Client secrets tab).`;
  }
  if (error === "invalid_grant") {
    return `${description ?? error}. Code may be expired or reused; try Log in again.`;
  }
  return description ?? error;
}

/**
 * OAuth redirect URI. Exchanges `code`, verifies ID token, seals session cookie.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const error = url.searchParams.get("error");
  const errorDescription = url.searchParams.get("error_description");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const clearOauth = [...clearOAuthCookieNames()];

  if (error) {
    console.error("[auth/callback] provider error", error, errorDescription);
    const auth = error === "access_denied" ? "denied" : "error";
    return redirectWithCookies(
      homeRedirect(auth, {
        error,
        description: hintForOidcError(error, errorDescription),
      }),
      [],
      clearOauth,
    );
  }

  try {
    const config = requireMatchboxConfig();
    const jar = await cookies();
    const oauth = {
      state: jar.get(AUTH_COOKIE.state)?.value ?? null,
      nonce: jar.get(AUTH_COOKIE.nonce)?.value ?? null,
      codeVerifier: jar.get(AUTH_COOKIE.verifier)?.value ?? null,
      returnTo: jar.get(AUTH_COOKIE.returnTo)?.value ?? "/",
    };

    if (!code || !state) {
      return redirectWithCookies(
        homeRedirect("state", {
          error: "missing_code_or_state",
          description: "Callback missing code or state query params.",
        }),
        [],
        clearOauth,
      );
    }
    if (!oauth.state || state !== oauth.state) {
      console.error("[auth/callback] state mismatch", {
        hasCookie: Boolean(oauth.state),
        queryState: Boolean(state),
      });
      return redirectWithCookies(
        homeRedirect("state", {
          error: "state_mismatch",
          description:
            "OAuth state cookie missing or mismatched after Matchbox return. Try Log in again (full page).",
        }),
        [],
        clearOauth,
      );
    }
    if (!oauth.nonce || !oauth.codeVerifier) {
      return redirectWithCookies(
        homeRedirect("state", {
          error: "missing_pkce",
          description: "PKCE verifier or nonce cookie missing. Try Log in again.",
        }),
        [],
        clearOauth,
      );
    }

    const tokens = await exchangeCode({
      ...matchboxCredentials(),
      code,
      redirectUri: config.redirectUri,
      codeVerifier: oauth.codeVerifier,
    });

    if (!tokens.idToken) {
      return redirectWithCookies(
        homeRedirect("error", {
          error: "missing_id_token",
          description: "Token response had no id_token.",
        }),
        [],
        clearOauth,
      );
    }

    const claims = await verifyIdToken(tokens.idToken, {
      clientId: config.clientId,
      nonce: oauth.nonce,
    });

    let user = claimsToUser(claims);
    try {
      const info = await fetchUserinfo({ accessToken: tokens.accessToken });
      user = claimsToUser({ ...claims, ...info, sub: claims.sub });
    } catch (err) {
      console.warn("[auth/callback] userinfo failed; using ID token claims", err);
    }

    if (!user.walletAddress) {
      console.warn("[auth/callback] ID token missing wallet_address");
    }

    try {
      await upsertMatchboxProfile({ user });
    } catch (err) {
      console.error("[auth/callback] matchbox profile upsert failed", err);
    }

    const sealed = await sealSession({
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      accessTokenExpiresAt: Date.now() + tokens.expiresIn * 1000,
    });

    const returnTo =
      oauth.returnTo.startsWith("/") && !oauth.returnTo.startsWith("//")
        ? oauth.returnTo
        : "/app/settings";
    const dest = new URL(returnTo, config.appUrl);
    dest.searchParams.set("auth", "ok");

    return redirectWithCookies(
      dest,
      [{ name: AUTH_COOKIE.session, value: sealed, session: true, maxAge: SESSION_TTL_SECONDS }],
      clearOauth,
    );
  } catch (err) {
    if (err instanceof OidcError) {
      console.error(
        "[auth/callback] OIDC",
        err.status,
        err.error,
        err.errorDescription,
      );
      return redirectWithCookies(
        homeRedirect("error", {
          error: err.error,
          description: hintForOidcError(err.error, err.errorDescription),
        }),
        [],
        clearOauth,
      );
    }
    console.error("[auth/callback]", err);
    const message = err instanceof Error ? err.message : "unknown_error";
    return redirectWithCookies(
      homeRedirect("error", {
        error: "callback_failed",
        description: message,
      }),
      [],
      clearOauth,
    );
  }
}
