"use client";

import { useAuth } from "@/lib/auth/provider";

function shortWallet(address: string) {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

const linkClass =
  "hidden sm:inline text-sm font-medium text-mute hover:text-forest transition-colors";

/**
 * Header auth control: Log in → Matchbox, or wallet chip + Log out when signed in.
 * Uses plain <a> so /api/auth/* does a full navigation (Next <Link> fetch hits CORS
 * on the Matchbox authorize redirect).
 */
export function AuthButton() {
  const { user, authenticated, configured, loading, loginHref, logoutHref } =
    useAuth();

  if (loading) {
    return (
      <span className={`${linkClass} opacity-50`} aria-hidden>
        …
      </span>
    );
  }

  if (authenticated && user?.walletAddress) {
    return (
      <div className="hidden sm:flex items-center gap-3">
        <span
          className="mono-label !normal-case !tracking-normal text-[12px] text-mute"
          title={user.walletAddress}
        >
          {shortWallet(user.walletAddress)}
        </span>
        <a href={logoutHref("/")} className={linkClass}>
          Log out
        </a>
      </div>
    );
  }

  if (authenticated && user) {
    return (
      <a href={logoutHref("/")} className={linkClass}>
        Log out
      </a>
    );
  }

  if (!configured) {
    return (
      <a
        href={loginHref("/")}
        className={linkClass}
        title="Add MATCHBOX_CLIENT_ID to enable Sign in with Matchbox"
      >
        Log in
      </a>
    );
  }

  return (
    <a href={loginHref("/")} className={linkClass}>
      Log in
    </a>
  );
}
