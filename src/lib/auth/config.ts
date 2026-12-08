import { siteConfig } from "@/lib/site";
import type { OidcScope } from "@matchbox-dev/sdk/oidc";

/**
 * openid + wallet work immediately. Do not request discord:* until Matchbox
 * has approved those scopes for the client — unapproved scopes return
 * `invalid_scope` and abort the whole authorize (not stripped server-side).
 */
const DEFAULT_SCOPES: OidcScope[] = ["openid", "wallet"];

function trim(value: string | undefined) {
  const v = value?.trim();
  return v ? v : undefined;
}

export function getMatchboxConfig() {
  const clientId = trim(process.env.MATCHBOX_CLIENT_ID);
  const clientSecret = trim(process.env.MATCHBOX_CLIENT_SECRET);
  const appUrl =
    trim(process.env.NEXT_PUBLIC_APP_URL) ??
    trim(process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined) ??
    siteConfig.url;

  const redirectUri =
    trim(process.env.MATCHBOX_REDIRECT_URI) ??
    `${appUrl.replace(/\/$/, "")}/api/auth/callback`;

  const scopesEnv = trim(process.env.MATCHBOX_SCOPES);
  const scopes = (scopesEnv
    ? (scopesEnv.split(/[,\s]+/).filter(Boolean) as OidcScope[])
    : DEFAULT_SCOPES) as readonly OidcScope[];

  return {
    clientId,
    clientSecret,
    redirectUri,
    scopes,
    appUrl: appUrl.replace(/\/$/, ""),
    configured: Boolean(clientId),
    /** Confidential when a secret is set; otherwise Public · PKCE. */
    confidential: Boolean(clientSecret),
  };
}

export function requireMatchboxConfig() {
  const config = getMatchboxConfig();
  if (!config.clientId) {
    throw new Error(
      "MATCHBOX_CLIENT_ID is not set. Create an app at https://developer.matchbox.markets and add the env var.",
    );
  }
  return { ...config, clientId: config.clientId };
}

export function getSessionSecret() {
  const secret =
    trim(process.env.AUTH_SESSION_SECRET) ??
    trim(process.env.MATCHBOX_CLIENT_SECRET);
  if (!secret || secret.length < 32) {
    throw new Error(
      "AUTH_SESSION_SECRET must be set to a random string of at least 32 characters.",
    );
  }
  return secret;
}
