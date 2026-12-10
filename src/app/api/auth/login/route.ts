import {
  buildAuthorizeUrl,
  createNonce,
  createPkcePair,
  createState,
} from "@matchbox-dev/sdk/oidc";
import { getMatchboxConfig, requireMatchboxConfig } from "@/lib/auth/config";
import { AUTH_COOKIE } from "@/lib/auth/cookies";
import {
  clearOAuthCookieNames,
  homeRedirect,
  redirectWithCookies,
} from "@/lib/auth/redirect";

/**
 * Start Sign in with Matchbox (authorization code + PKCE S256).
 * Full-page redirect; cookies are set on this response.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const returnTo = url.searchParams.get("returnTo") || "/app/settings";
  const safeReturn =
    returnTo.startsWith("/") && !returnTo.startsWith("//")
      ? returnTo
      : "/app/settings";

  try {
    const config = requireMatchboxConfig();
    const pkce = await createPkcePair();
    const state = createState();
    const nonce = createNonce();

    const authorizeUrl = buildAuthorizeUrl({
      clientId: config.clientId,
      redirectUri: config.redirectUri,
      scopes: config.scopes,
      state,
      nonce,
      codeChallenge: pkce.codeChallenge,
    });

    return redirectWithCookies(authorizeUrl, [
      { name: AUTH_COOKIE.state, value: state },
      { name: AUTH_COOKIE.nonce, value: nonce },
      { name: AUTH_COOKIE.verifier, value: pkce.codeVerifier },
      { name: AUTH_COOKIE.returnTo, value: safeReturn },
    ]);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Matchbox auth is not configured";
    console.error("[auth/login]", message);
    return redirectWithCookies(
      homeRedirect("unconfigured", {
        error: "unconfigured",
        description: message,
      }),
      [],
      [...clearOAuthCookieNames()],
    );
  }
}
