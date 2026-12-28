import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseAuthConfigured } from "@/lib/supabase/env";
import { googleProviderLinked, isGmailAddress } from "@/lib/auth/gmail";
import {
  getGoogleLinkByUser,
  getGoogleLinkByWallet,
} from "@/lib/storage/google-links";
import { isDatabaseConfigured } from "@/lib/db";

export async function GET(request: Request) {
  if (!isSupabaseAuthConfigured()) {
    return NextResponse.json({
      configured: false,
      signedIn: false,
      gmail: false,
      email: null,
      userId: null,
      linkedWallet: null,
      walletLinked: false,
    });
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  const email = user?.email?.toLowerCase() ?? null;
  const gmail = Boolean(
    user && googleProviderLinked(user) && isGmailAddress(email),
  );

  const wallet = new URL(request.url).searchParams.get("wallet");
  let linkedWallet: string | null = null;
  let walletLinked = false;

  if (isDatabaseConfigured() && user && gmail) {
    const byUser = await getGoogleLinkByUser(user.id);
    linkedWallet = byUser?.walletAddress ?? null;
    if (wallet && isAddress(wallet)) {
      const byWallet = await getGoogleLinkByWallet(wallet);
      walletLinked = Boolean(byWallet && byWallet.userId === user.id);
    }
  }

  return NextResponse.json({
    configured: true,
    signedIn: Boolean(user),
    gmail,
    email: gmail ? email : null,
    userId: gmail ? user?.id ?? null : null,
    linkedWallet,
    walletLinked,
  });
}
