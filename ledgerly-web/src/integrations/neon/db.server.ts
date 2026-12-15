import { ensureNeonEnvLoaded } from "./env.server";
import pg from "pg";

const { Pool } = pg;

let pool: pg.Pool | undefined;

export function getPooledDatabaseUrl(): string {
  ensureNeonEnvLoaded();
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error("Missing DATABASE_URL environment variable for Neon Postgres.");
  }
  return raw.replace("sslmode=require", "sslmode=verify-full");
}

export function getDatabaseName(): string {
  ensureNeonEnvLoaded();
  const urlStr = process.env.DATABASE_URL;
  if (!urlStr) return "neondb";
  try {
    const parsed = new URL(urlStr);
    return parsed.pathname.replace(/^\//, "") || "neondb";
  } catch {
    return "neondb";
  }
}

export function getPool(): pg.Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: getPooledDatabaseUrl(),
      max: 10,
      idleTimeoutMillis: 30_000,
    });
    pool.on("error", (err) => {
      console.error("[Neon Postgres] Idle pool client error:", err);
    });
  }
  return pool;
}

export async function pgQuery<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<pg.QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function withPgTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
