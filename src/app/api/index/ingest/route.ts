import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db";
import { ingestEventBatch } from "@/lib/index/ingest";
import type { IngestRequest } from "@/lib/index/types";

/**
 * POST /api/index/ingest
 *
 * Auth model #1 — Open ingest with validation (see docs/event-index.md and
 * `src/lib/index/ingest.ts`). Frontend scans RPC and posts decoded batches;
 * server validates allowlists + cursor adjacency and upserts wide rows.
 */
export async function POST(request: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return NextResponse.json(
        { error: "DATABASE_URL is not configured" },
        { status: 503 },
      );
    }
    const body = (await request.json()) as IngestRequest;
    const result = await ingestEventBatch(body);
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Ingest failed";
    const status = /Reorg detected/i.test(message)
      ? 409
      : /allowlisted|Unknown eventKey|contiguous|Invalid|exceeds|must match|not a registered|does not match canonical|Duplicate submitted|ahead of the RPC chain tip|tipBlockHash does not match/i.test(
            message,
          )
        ? 400
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
