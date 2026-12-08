import {
  buildAuthorizeUrl,
  createNonce,
  createPkcePair,
  createState,
} from "@matchbox-dev/sdk/oidc";
import { NextResponse } from "next/server";
import { getMatchboxConfig, requireMatchboxConfig } from "@/lib/auth/config";
import { setOAuthCookies, setReturnToCookie } from "@/lib/auth/cookies";

function appOrigin() {
  return getMatchboxConfig().appUrl;
}

/**
 * Start Sign in with Matchbox (authorization code + PKCE S256).
 * Redirects to Matchbox authorize, or home with ?auth=unconfigured if unset.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const returnTo = url.searchParams.get("returnTo") || "/";

  try {
    const config = requireMatchboxConfig();
    const pkce = await createPkcePair();
    const state = createState();
    const nonce = createNonce();

    await setOAuthCookies({
      state,
      nonce,
      codeVerifier: pkce.codeVerifier,
    });
    await setReturnToCookie(returnTo);

    const authorizeUrl = buildAuthorizeUrl({
      clientId: config.clientId,
      redirectUri: config.redirectUri,
      scopes: config.scopes,
      state,
      nonce,
      codeChallenge: pkce.codeChallenge,
    });

    return NextResponse.redirect(authorizeUrl);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Matchbox auth is not configured";
    console.error("[auth/login]", message);
    const dest = new URL("/", appOrigin());
    dest.searchParams.set("auth", "unconfigured");
    return NextResponse.redirect(dest);
  }
}
