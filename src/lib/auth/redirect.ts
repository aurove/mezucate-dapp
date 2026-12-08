import { NextResponse } from "next/server";
import { getMatchboxConfig } from "./config";
import { AUTH_COOKIE, oauthCookieOptions, sessionCookieOptions } from "./cookies";

/** Build a same-origin home redirect with auth result query params. */
export function homeRedirect(
  auth?: string,
  detail?: { error?: string; description?: string },
) {
  const dest = new URL("/", getMatchboxConfig().appUrl);
  if (auth) dest.searchParams.set("auth", auth);
  if (detail?.error) dest.searchParams.set("auth_error", detail.error);
  if (detail?.description) {
    dest.searchParams.set("auth_error_description", detail.description.slice(0, 300));
  }
  return dest;
}

/**
 * Attach Set-Cookie on the response itself.
 * Prefer this over cookies().set() + redirect — mutations can be dropped on
 * external redirects in some Next/Vercel paths.
 */
export function redirectWithCookies(
  location: string | URL,
  sets: Array<{
    name: string;
    value: string;
    maxAge?: number;
    session?: boolean;
  }>,
  clears: string[] = [],
) {
  const res = NextResponse.redirect(location);
  for (const cookie of sets) {
    const opts = cookie.session
      ? sessionCookieOptions(cookie.maxAge ?? 60 * 60 * 24 * 30)
      : oauthCookieOptions(cookie.maxAge ?? 600);
    res.cookies.set(cookie.name, cookie.value, opts);
  }
  for (const name of clears) {
    res.cookies.set(name, "", { ...oauthCookieOptions(0), maxAge: 0 });
  }
  return res;
}

export function clearOAuthCookieNames() {
  return [
    AUTH_COOKIE.state,
    AUTH_COOKIE.nonce,
    AUTH_COOKIE.verifier,
    AUTH_COOKIE.returnTo,
  ] as const;
}
