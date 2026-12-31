import { createHash } from "node:crypto";

type Env = Record<string, string | undefined>;
type Command = (string | number)[];
export type Redis = (command: Command) => Promise<unknown>;

/** Credentials are server-only. An absent config disables optional caching, not DB access. */
export function redisConfig(env: Env = process.env) {
  const {
    UPSTASH_REDIS_REST_URL: url,
    UPSTASH_REDIS_REST_TOKEN: token,
    REDIS_NAMESPACE: namespace,
  } = env;
  if (!url && !token && !namespace) return null;
  if (!url || !token || !namespace || !/^[a-zA-Z0-9_-]{3,64}$/.test(namespace))
    throw new Error("Incomplete Redis configuration");
  const endpoint = new URL(url);
  if (
    endpoint.protocol !== "https:" ||
    !/^[a-z0-9-]+\.upstash\.io$/.test(endpoint.hostname) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.port ||
    endpoint.pathname !== "/" ||
    endpoint.search ||
    endpoint.hash
  )
    throw new Error("Invalid Redis endpoint");
  return { url: endpoint.origin, token, namespace };
}

export function redisClient(
  config: NonNullable<ReturnType<typeof redisConfig>>,
  fetcher = fetch,
): Redis {
  return async (command) => {
    const response = await fetcher(config.url, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
      headers: { Authorization: "Bearer " + config.token, "Content-Type": "application/json" },
      body: JSON.stringify(command),
    });
    if (!response.ok) throw new Error("Redis request failed");
    const body = (await response.json()) as { result?: unknown; error?: unknown };
    if (body.error || !Object.hasOwn(body, "result")) throw new Error("Redis command failed");
    return body.result;
  };
}

export function redisKey(namespace: string, domain: "catalog" | "rate", scope: string) {
  return (
    "khataflow:v1:" +
    namespace +
    ":" +
    domain +
    ":" +
    createHash("sha256").update(scope).digest("hex")
  );
}

/** Cache is expendable. The caller must authorize before invoking this helper.
 * Invalid/oversized entries are misses; never cache an unsuccessful DB read. */
export async function cacheAside<T>(
  redis: Redis | null,
  key: string,
  ttl: number,
  load: () => Promise<T>,
  parse: (value: unknown) => T,
): Promise<T> {
  if (!redis) return load();
  try {
    const cached = await redis(["GET", key]);
    if (typeof cached === "string" && cached.length <= 128_000) return parse(JSON.parse(cached));
  } catch {
    /* fall back to authoritative DB */
  }
  const value = await load();
  const encoded = JSON.stringify(value);
  if (encoded.length <= 128_000) {
    try {
      await redis(["SET", key, encoded, "EX", ttl]);
    } catch {
      /* cache optional */
    }
  }
  return value;
}

export async function invalidateCache(redis: Redis | null, key: string) {
  if (redis) {
    try {
      await redis(["DEL", key]);
    } catch {
      /* bounded TTL limits stale metadata */
    }
  }
}

// Atomic counter and expiry across instances; no separate INCR/EXPIRE race.
const RATE_SCRIPT =
  "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return {n,redis.call('TTL',KEYS[1])}";
export async function distributedRateLimit(
  redis: Redis,
  key: string,
  limit: number,
  windowSeconds: number,
) {
  const result = await redis(["EVAL", RATE_SCRIPT, 1, key, windowSeconds]);
  if (
    !Array.isArray(result) ||
    result.length !== 2 ||
    !Number.isInteger(result[0]) ||
    result[0] < 1 ||
    !Number.isInteger(result[1]) ||
    result[1] < 0
  )
    throw new Error("Invalid Redis rate response");
  return { success: result[0] <= limit, retryAfterSec: Math.max(1, result[1]) };
}
