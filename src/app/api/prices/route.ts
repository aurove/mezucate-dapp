import { NextResponse } from "next/server";
import { fetchSpotPrices } from "@/lib/prices/fetchSpot";

export async function GET() {
  try {
    const prices = await fetchSpotPrices();
    return NextResponse.json(prices, {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to fetch spot prices";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
