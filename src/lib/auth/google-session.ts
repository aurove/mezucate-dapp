import "server-only";

import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseAuthConfigured } from "@/lib/supabase/env";
import { googleProviderLinked, isGmailAddress } from "./gmail";
import { getGoogleLinkByWallet } from "@/lib/storage/google-links";
import { addressesEqual } from "@/lib/storage/addresses";

export class GoogleAuthError extends Error {
  status: number;
  constructor(message: string, status = 403) {
    super(message);
    this.status = status;
  }
}

export async function requireGoogleUser(): Promise<User> {
  if (!isSupabaseAuthConfigured()) {
    throw new GoogleAuthError("Google sign-in is not configured", 503);
  }
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new GoogleAuthError("Sign in with Google to continue", 401);
  }
  const user = data.user;
  if (!googleProviderLinked(user) || !isGmailAddress(user.email)) {
    throw new GoogleAuthError(
      "Link a Gmail Google account to continue",
      403,
    );
  }
  return user;
}

export async function requireGmailLinkedWallet(wallet: string): Promise<{
  user: User;
  email: string;
}> {
  const user = await requireGoogleUser();
  const link = await getGoogleLinkByWallet(wallet);
  if (!link || link.userId !== user.id) {
    throw new GoogleAuthError(
      "Link this wallet to your Gmail account to continue",
      403,
    );
  }
  if (!addressesEqual(link.walletAddress, wallet)) {
    throw new GoogleAuthError(
      "Link this wallet to your Gmail account to continue",
      403,
    );
  }
  return { user, email: link.email };
}
