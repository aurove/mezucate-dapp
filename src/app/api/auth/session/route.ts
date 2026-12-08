import { NextResponse } from "next/server";
import { getPublicSession } from "@/lib/auth/current";

/** Public session snapshot for the client AuthProvider. */
export async function GET() {
  const session = await getPublicSession();
  return NextResponse.json(session, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
