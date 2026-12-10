#!/usr/bin/env node
/**
 * Apply SQL files in supabase/migrations/ in lexicographic order.
 * Tracks applied files in schema_migrations so each runs once.
 *
 * Used on Vercel before `next build` (see package.json "build").
 * Prefers DIRECT_URL / DATABASE_URL_UNPOOLED when set (session mode),
 * else DATABASE_URL.
 *
 * Skip (exit 0) when DATABASE_URL is unset and we are not on Vercel.
 * On Vercel, missing DATABASE_URL fails the build.
 */
import { readdir, readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = join(__dirname, "..", "supabase", "migrations");

function databaseUrl() {
  const candidates = [
    process.env.DIRECT_URL,
    process.env.DATABASE_URL_UNPOOLED,
    process.env.POSTGRES_URL_NON_POOLING,
    process.env.DATABASE_URL,
  ];
  for (const value of candidates) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

async function listMigrationFiles() {
  const entries = await readdir(MIGRATIONS_DIR);
  return entries
    .filter((name) => name.endsWith(".sql") && !name.startsWith("."))
    .sort();
}

async function main() {
  const url = databaseUrl();
  if (!url) {
    if (process.env.VERCEL) {
      console.error(
        "[migrate] DATABASE_URL (or DIRECT_URL) is required on Vercel builds.",
      );
      process.exit(1);
    }
    console.warn("[migrate] No DATABASE_URL; skipping migrations.");
    return;
  }

  const files = await listMigrationFiles();
  if (files.length === 0) {
    console.log("[migrate] No SQL files in supabase/migrations.");
    return;
  }

  const sql = postgres(url, {
    max: 1,
    idle_timeout: 20,
    connect_timeout: 30,
    // DDL scripts are multi-statement; avoid prepared-statement path.
    prepare: false,
    onnotice: () => {},
  });

  try {
    await sql.unsafe(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const appliedRows = await sql`
      SELECT id FROM schema_migrations
    `;
    const applied = new Set(appliedRows.map((row) => row.id));

    let ran = 0;
    for (const file of files) {
      if (applied.has(file)) {
        console.log(`[migrate] skip ${file}`);
        continue;
      }

      const body = await readFile(join(MIGRATIONS_DIR, file), "utf8");
      console.log(`[migrate] apply ${file}`);
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`
          INSERT INTO schema_migrations (id) VALUES (${file})
        `;
      });
      ran += 1;
    }

    console.log(
      `[migrate] done — ${ran} applied, ${files.length - ran} already present (${files.length} total).`,
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error("[migrate] failed:", err);
  process.exit(1);
});
