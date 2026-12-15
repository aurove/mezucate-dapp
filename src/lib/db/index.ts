import "server-only";

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import * as schema from "./schema";

export type MezucateDatabase = PostgresJsDatabase<typeof schema>;

type DatabaseCache = {
  client: ReturnType<typeof postgres>;
  db: MezucateDatabase;
};

const globalForDb = globalThis as typeof globalThis & {
  __mezucateDatabase?: DatabaseCache;
};

function getDatabaseUrl(): string {
  const value = process.env.DATABASE_URL?.trim();
  if (!value) {
    throw new Error("DATABASE_URL is not configured.");
  }
  return value;
}

function createDatabase(): DatabaseCache {
  const client = postgres(getDatabaseUrl(), {
    // Allow a few concurrent queries (cursor list + source resolve, counts).
    // Keep low for serverless session-pooler friendliness.
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  const db = drizzle(client, { schema });
  return { client, db };
}

function getDatabase(): DatabaseCache {
  if (!globalForDb.__mezucateDatabase) {
    globalForDb.__mezucateDatabase = createDatabase();
  }
  return globalForDb.__mezucateDatabase;
}

/** Lazy proxy so importing this module does not require DATABASE_URL until first query. */
export const db = new Proxy({} as MezucateDatabase, {
  get(_target, prop, receiver) {
    const database = getDatabase().db;
    const value = Reflect.get(database, prop, receiver);
    return typeof value === "function" ? value.bind(database) : value;
  },
});

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
export * from "./schema";
