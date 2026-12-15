import { Hono } from "hono";
import { cors } from "hono/cors";
import { Pool } from "pg";
import { attachDatabasePool } from "@neon/functions";
import { createRemoteJWKSet, jwtVerify } from "jose";

const connectionString = (process.env.DATABASE_URL || "").replace(
  "sslmode=require",
  "sslmode=verify-full",
);

const pool = new Pool({
  connectionString,
  max: 5,
});
attachDatabasePool(pool);

const jwksUrl = process.env.NEON_AUTH_JWKS_URL;
const authBaseUrl = process.env.NEON_AUTH_BASE_URL;
const jwks = jwksUrl ? createRemoteJWKSet(new URL(jwksUrl)) : null;
const issuer = authBaseUrl ? new URL(authBaseUrl).origin : undefined;

async function authenticateBearer(request: Request): Promise<string | null> {
  if (!jwks || !issuer) return null;
  const auth = request.headers.get("authorization");
  if (!auth?.toLowerCase().startsWith("bearer ")) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer });
    return typeof payload.sub === "string" && payload.sub.length > 0 ? payload.sub : null;
  } catch {
    return null;
  }
}

const app = new Hono();

app.use(
  "*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
  }),
);

app.get("/", async (c) => {
  const { rows } = await pool.query<{ db: string; server_time: string }>(
    "SELECT current_database() AS db, now()::text AS server_time",
  );
  return c.json({
    ok: true,
    service: "khataapi",
    branch: process.env.NEON_BRANCH || "unknown",
    branchId: process.env.NEON_BRANCH_ID || "unknown",
    database: rows[0]?.db ?? "unknown",
    serverTime: rows[0]?.server_time ?? new Date().toISOString(),
  });
});

app.get("/health", async (c) => {
  const { rows } = await pool.query<{ ok: number }>("SELECT 1 AS ok");
  return c.json({
    ok: rows[0]?.ok === 1,
    service: "khataapi",
    branch: process.env.NEON_BRANCH || "unknown",
  });
});

app.get("/summary", async (c) => {
  const userId = await authenticateBearer(c.req.raw);
  if (!userId) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const [businessesRes, entriesRes, docsRes] = await Promise.all([
    pool.query<{ id: string; name: string; currency: string }>(
      "SELECT id, name, currency FROM public.neon_businesses WHERE owner_id = $1 ORDER BY created_at ASC LIMIT 5",
      [userId],
    ),
    pool.query<{
      entry_type: string;
      total_minor: string;
      entry_count: string;
    }>(
      `SELECT entry_type, COALESCE(SUM(amount_minor), 0)::text AS total_minor, COUNT(*)::text AS entry_count
       FROM public.neon_ledger_entries
       WHERE owner_id = $1
       GROUP BY entry_type`,
      [userId],
    ),
    pool.query<{ doc_count: string }>(
      "SELECT COUNT(*)::text AS doc_count FROM public.neon_documents WHERE owner_id = $1",
      [userId],
    ),
  ]);

  return c.json({
    ok: true,
    userId,
    branch: process.env.NEON_BRANCH || "unknown",
    businesses: businessesRes.rows,
    totals: entriesRes.rows,
    documentCount: Number(docsRes.rows[0]?.doc_count ?? 0),
  });
});

export default app;
