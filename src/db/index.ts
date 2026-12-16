import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

function connect() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 5_000,
  });
  // On Vercel, closes idle connections before the server is paused.
  attachDatabasePool(pool);
  return drizzle(pool, { schema });
}

// `next dev` reloads this file on every change, so the connection is kept
// outside it. Connecting on first use lets `next build` run without a database.
const shared = globalThis as { db?: ReturnType<typeof connect> };

export function getDb() {
  return (shared.db ??= connect());
}
