import { cookies } from "next/headers";

export const AUTH_COOKIE = {
  session: "mz_session",
  state: "mz_oauth_state",
  nonce: "mz_oauth_nonce",
  verifier: "mz_oauth_verifier",
  returnTo: "mz_oauth_return",
} as const;

const isProd = process.env.NODE_ENV === "production";

export function oauthCookieOptions(maxAgeSeconds = 600) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isProd,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export function sessionCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isProd,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export async function setOAuthCookies(input: {
  state: string;
  nonce: string;
  codeVerifier: string;
}) {
  const jar = await cookies();
  const opts = oauthCookieOptions(600);
  jar.set(AUTH_COOKIE.state, input.state, opts);
  jar.set(AUTH_COOKIE.nonce, input.nonce, opts);
  jar.set(AUTH_COOKIE.verifier, input.codeVerifier, opts);
}

export async function readOAuthCookies() {
  const jar = await cookies();
  return {
    state: jar.get(AUTH_COOKIE.state)?.value ?? null,
    nonce: jar.get(AUTH_COOKIE.nonce)?.value ?? null,
    codeVerifier: jar.get(AUTH_COOKIE.verifier)?.value ?? null,
  };
}

export async function setReturnToCookie(returnTo: string) {
  const jar = await cookies();
  const path = returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/";
  jar.set(AUTH_COOKIE.returnTo, path, oauthCookieOptions(600));
}

export async function readAndClearReturnToCookie() {
  const jar = await cookies();
  const value = jar.get(AUTH_COOKIE.returnTo)?.value;
  jar.delete(AUTH_COOKIE.returnTo);
  if (value && value.startsWith("/") && !value.startsWith("//")) return value;
  return "/";
}

export async function clearOAuthCookies() {
  const jar = await cookies();
  for (const name of [
    AUTH_COOKIE.state,
    AUTH_COOKIE.nonce,
    AUTH_COOKIE.verifier,
    AUTH_COOKIE.returnTo,
  ] as const) {
    jar.delete(name);
  }
}

export async function setSessionCookie(value: string, maxAgeSeconds: number) {
  const jar = await cookies();
  jar.set(AUTH_COOKIE.session, value, sessionCookieOptions(maxAgeSeconds));
}

export async function readSessionCookie() {
  const jar = await cookies();
  return jar.get(AUTH_COOKIE.session)?.value ?? null;
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(AUTH_COOKIE.session);
}
