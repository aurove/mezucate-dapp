import "server-only";

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { getBlockchainTime } from "@/lib/web3/blockchain-time";
import * as schema from "./schema";

export type MezucateDatabase = PostgresJsDatabase<typeof schema>;

type DatabaseCache = {
  client: ReturnType<typeof postgres>;
  db: MezucateDatabase;
  blockchainTime?: boolean;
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

type SqlClient = ReturnType<typeof postgres>;

function isWrite(query: string): boolean {
  return (
    /^\s*(insert|update|merge)\b/i.test(query) ||
    (/^\s*with\b/i.test(query) && /\b(insert\s+into|update\s+"?[\w]+"?\s+set)\b/i.test(query))
  );
}

async function syncBlockchainClock(client: SqlClient): Promise<void> {
  const time = await getBlockchainTime();
  await client.unsafe(
    `insert into public.mezucate_blockchain_clock
       (id, chain_id, block_number, block_timestamp)
     values (1, $1, $2, to_timestamp($3))
     on conflict (id) do update set
       chain_id = excluded.chain_id,
       block_number = excluded.block_number,
       block_timestamp = excluded.block_timestamp
     where mezucate_blockchain_clock.chain_id is distinct from excluded.chain_id
        or mezucate_blockchain_clock.block_number is distinct from excluded.block_number
        or mezucate_blockchain_clock.block_timestamp is distinct from excluded.block_timestamp`,
    [time.chainId, time.blockNumber, time.timestampMs / 1000],
  );
}

/** Refresh the stored blockchain time before every Drizzle insert or update. */
function withBlockchainTime(client: SqlClient, inTransaction = false): SqlClient {
  let pendingSync: Promise<void> | null = null;

  const sync = () => {
    if (inTransaction) return syncBlockchainClock(client);
    if (!pendingSync) {
      pendingSync = syncBlockchainClock(client).finally(() => {
        pendingSync = null;
      });
    }
    return pendingSync;
  };

  const wrapScope = (method: "begin" | "savepoint") => {
    return (...args: unknown[]) => {
      const index = args.findIndex((arg) => typeof arg === "function");
      if (index >= 0) {
        const callback = args[index] as (tx: SqlClient) => unknown;
        args[index] = (tx: SqlClient) => callback(withBlockchainTime(tx, true));
      }
      const fn = (client as unknown as Record<string, (...a: unknown[]) => unknown>)[method];
      return fn.apply(client, args);
    };
  };

  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop === "unsafe") {
        return (...args: Parameters<SqlClient["unsafe"]>) => {
          if (!isWrite(args[0])) return target.unsafe(...args);
          let arrayMode = false;
          let result: Promise<unknown> | null = null;
          const run = () => {
            if (!result) {
              result = sync().then(() => {
                const query = target.unsafe(...args);
                return arrayMode ? query.values() : query;
              });
            }
            return result;
          };
          const deferred = {
            values() {
              arrayMode = true;
              return deferred;
            },
            then<A = unknown, B = never>(
              onfulfilled?: ((value: unknown) => A | PromiseLike<A>) | null,
              onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
            ) {
              return run().then(onfulfilled, onrejected);
            },
            catch<B = never>(
              onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
            ) {
              return run().catch(onrejected);
            },
            finally(onfinally?: (() => void) | null) {
              return run().finally(onfinally);
            },
          };
          return deferred;
        };
      }
      if (
        (prop === "begin" || prop === "savepoint") &&
        typeof Reflect.get(target, prop, receiver) === "function"
      ) {
        return wrapScope(prop);
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

function createDatabase(): DatabaseCache {
  const client = postgres(getDatabaseUrl(), {
    // Allow a few concurrent queries (cursor list + source resolve, counts).
    // Keep low for serverless session-pooler friendliness.
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  const db = drizzle(withBlockchainTime(client), { schema });
  return { client, db, blockchainTime: true };
}

function getDatabase(): DatabaseCache {
  const cached = globalForDb.__mezucateDatabase;
  if (cached && !cached.blockchainTime) {
    void cached.client.end({ timeout: 5 });
    globalForDb.__mezucateDatabase = undefined;
  }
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
