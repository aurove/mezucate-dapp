import { NextResponse } from "next/server";
import { REFERRAL_COOKIE } from "@/lib/growth/config";

type Ctx = { params: Promise<{ code: string }> };

/** GET /r/[code] — store referral code cookie and send user to Growth. */
export async function GET(request: Request, ctx: Ctx) {
  const { code: raw } = await ctx.params;
  const code = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const url = new URL(request.url);
  const dest = new URL(
    `/app/growth${code ? `?ref=${encodeURIComponent(code)}` : ""}`,
    url.origin,
  );
  const res = NextResponse.redirect(dest);
  if (code.length >= 6 && code.length <= 12) {
    res.cookies.set(REFERRAL_COOKIE, code, {
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
      sameSite: "lax",
      httpOnly: false,
    });
  }
  return res;
}
