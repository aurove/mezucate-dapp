import {
  OidcError,
  exchangeCode,
  verifyIdToken,
} from "@matchbox-dev/sdk/oidc";
import { NextResponse } from "next/server";
import { getMatchboxConfig, requireMatchboxConfig } from "@/lib/auth/config";
import {
  clearOAuthCookies,
  readAndClearReturnToCookie,
  readOAuthCookies,
} from "@/lib/auth/cookies";
import { matchboxCredentials } from "@/lib/auth/credentials";
import { claimsToUser, persistSession } from "@/lib/auth/session";

function home(auth?: string) {
  const dest = new URL("/", getMatchboxConfig().appUrl);
  if (auth) dest.searchParams.set("auth", auth);
  return dest;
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

  if (error) {
    console.error("[auth/callback] provider error", error, errorDescription);
    await clearOAuthCookies();
    return NextResponse.redirect(
      home(error === "access_denied" ? "denied" : "error"),
    );
  }

  try {
    const config = requireMatchboxConfig();
    const oauth = await readOAuthCookies();

    if (!code || !state || !oauth.state || state !== oauth.state) {
      await clearOAuthCookies();
      return NextResponse.redirect(home("state"));
    }
    if (!oauth.nonce || !oauth.codeVerifier) {
      await clearOAuthCookies();
      return NextResponse.redirect(home("state"));
    }

    const tokens = await exchangeCode({
      ...matchboxCredentials(),
      code,
      redirectUri: config.redirectUri,
      codeVerifier: oauth.codeVerifier,
    });

    if (!tokens.idToken) {
      await clearOAuthCookies();
      return NextResponse.redirect(home("error"));
    }

    const claims = await verifyIdToken(tokens.idToken, {
      clientId: config.clientId,
      nonce: oauth.nonce,
    });

    const user = claimsToUser(claims);
    // Prefer wallet_address as the durable identity key (docs/id.matchbox.md).
    if (!user.walletAddress) {
      console.warn("[auth/callback] ID token missing wallet_address");
    }

    await persistSession({
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      accessTokenExpiresAt: Date.now() + tokens.expiresIn * 1000,
    });

    const returnTo = await readAndClearReturnToCookie();
    await clearOAuthCookies();
    const dest = new URL(returnTo, config.appUrl);
    dest.searchParams.set("auth", "ok");
    return NextResponse.redirect(dest);
  } catch (err) {
    await clearOAuthCookies();
    if (err instanceof OidcError) {
      console.error(
        "[auth/callback] OIDC",
        err.status,
        err.error,
        err.errorDescription,
      );
    } else {
      console.error("[auth/callback]", err);
    }
    return NextResponse.redirect(home("error"));
  }
}
