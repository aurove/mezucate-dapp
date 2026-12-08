import { revokeToken } from "@matchbox-dev/sdk/oidc";
import { NextResponse } from "next/server";
import { getMatchboxConfig } from "@/lib/auth/config";
import { matchboxCredentials } from "@/lib/auth/credentials";
import { destroySession, loadSession } from "@/lib/auth/session";

function redirectHome(request: Request) {
  const returnTo = new URL(request.url).searchParams.get("returnTo");
  const base = getMatchboxConfig().appUrl;
  if (returnTo && returnTo.startsWith("/") && !returnTo.startsWith("//")) {
    return NextResponse.redirect(new URL(returnTo, base));
  }
  return NextResponse.redirect(new URL("/", base));
}

/**
 * Revoke Matchbox refresh token (best-effort) and clear the local session cookie.
 */
export async function GET(request: Request) {
  const session = await loadSession();
  if (session?.refreshToken && getMatchboxConfig().configured) {
    try {
      await revokeToken({
        ...matchboxCredentials(),
        token: session.refreshToken,
        tokenTypeHint: "refresh_token",
      });
    } catch (error) {
      console.warn("[auth/logout] revoke failed", error);
    }
  }
  await destroySession();
  return redirectHome(request);
}

export async function POST(request: Request) {
  return GET(request);
}
