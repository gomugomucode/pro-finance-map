import { Receiver } from "@upstash/qstash";
import pg from "pg";

type Env = Record<string, string | undefined>;
type JobResult = { enqueued: number; posted: number; skipped: number; deferred: number };
const jobPath = "/api/jobs/recurring";
const payload = '{"job":"recurring-v1"}';

export function recurringConfig(env: Env) {
  if (env.RECURRING_WORKER_ENABLED !== "true") return null;
  const url = new URL(env.RECURRING_WORKER_DATABASE_URL ?? "");
  const destination = new URL(env.QSTASH_RECURRING_DESTINATION ?? "");
  if (
    env.RECURRING_WORKER_STAGE !== "review" ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.hostname !== env.RECURRING_WORKER_EXPECTED_HOST ||
    !/^[a-z0-9-]+\.c-[0-9]+\.[a-z0-9-]+\.aws\.neon\.tech$/.test(url.hostname) ||
    url.username !== "khataflow_recurring_worker" ||
    !url.password ||
    url.pathname !== "/neondb" ||
    url.port ||
    url.hash ||
    url.searchParams.get("sslmode") !== "verify-full" ||
    [...url.searchParams.keys()].length !== 1 ||
    destination.protocol !== "https:" ||
    destination.username ||
    destination.password ||
    destination.port ||
    destination.search ||
    destination.hash ||
    destination.pathname !== jobPath ||
    !env.QSTASH_CURRENT_SIGNING_KEY ||
    !env.QSTASH_NEXT_SIGNING_KEY
  )
    throw new Error("Invalid isolated recurring worker configuration");
  return {
    connectionString: url.toString(),
    destination: destination.toString(),
    currentSigningKey: env.QSTASH_CURRENT_SIGNING_KEY,
    nextSigningKey: env.QSTASH_NEXT_SIGNING_KEY,
  };
}
type Config = NonNullable<ReturnType<typeof recurringConfig>>;

async function runBatch(config: Config): Promise<JobResult> {
  const client = new pg.Client({
    connectionString: config.connectionString,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
  });
  await client.connect();
  try {
    await client.query("BEGIN");
    // Serialize competing triggers, release automatically at transaction end.
    const {
      rows: [lock],
    } = await client.query("select pg_try_advisory_xact_lock(791327, 1) acquired");
    if (lock?.acquired !== true) throw new Error("Worker busy");
    const {
      rows: [queued],
    } = await client.query("select khataflow_jobs.enqueue_due(10) n");
    if (!Number.isInteger(queued?.n) || queued.n < 0 || queued.n > 10)
      throw new Error("Invalid queue response");
    const result = { enqueued: queued.n as number, posted: 0, skipped: 0, deferred: 0 };
    for (let i = 0; i < 10; i++) {
      const {
        rows: [row],
      } = await client.query("select khataflow_jobs.process_one() s");
      const outcome: unknown = row?.s;
      if (outcome === "empty") break;
      if (outcome !== "posted" && outcome !== "skipped" && outcome !== "deferred")
        throw new Error("Unknown queue outcome");
      result[outcome]++;
    }
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

function reply(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

/** Only a signed, exact QStash delivery to the configured review destination may run the worker. */
export async function handleRecurringQstash(
  request: Request,
  env: Env = process.env,
  execute: (config: Config) => Promise<JobResult> = runBatch,
) {
  if (request.method !== "POST") return reply(405);
  let config: Config | null;
  try {
    config = recurringConfig(env);
  } catch {
    return reply(503);
  }
  if (!config) return reply(404);
  if (request.url !== config.destination) return reply(403);
  const signature = request.headers.get("Upstash-Signature");
  if (!signature || signature.length > 4096) return reply(401);
  // Only this exact short message is accepted. Bound stream reads, even without Content-Length.
  const reader = request.body?.getReader();
  if (!reader) return reply(400);
  let body = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 128) {
        await reader.cancel();
        return reply(413);
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch {
    return reply(400);
  }
  if (body !== payload) return reply(400);
  try {
    const receiver = new Receiver({
      currentSigningKey: config.currentSigningKey,
      nextSigningKey: config.nextSigningKey,
    });
    if (!(await receiver.verify({ signature, body, url: config.destination }))) return reply(401);
  } catch {
    return reply(401);
  }
  try {
    await execute(config);
    return reply(204);
  } catch {
    // QStash may retry after infrastructure failure. Financial occurrence deduplication is in SQL.
    return reply(503);
  }
}
