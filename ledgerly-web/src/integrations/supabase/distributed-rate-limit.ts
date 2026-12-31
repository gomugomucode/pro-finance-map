import { createMiddleware } from "@tanstack/react-start";
import { checkRateLimit, getRateLimitKey } from "@/lib/rate-limit";

/** No IP trust: use verified user identity from the preceding auth middleware. */
export const applyDistributedRateLimit = (endpoint: string, limit = 60, windowSeconds = 60) =>
  createMiddleware({ type: "function" }).server(async ({ next, context }) => {
    const userId = (context as { userId?: string } | undefined)?.userId;
    if (!userId) throw new Error("Unauthorized");
    const { redisConfig, redisClient, redisKey, distributedRateLimit } =
      await import("@/lib/redis.server");
    const key = getRateLimitKey(endpoint, userId);
    let result;
    try {
      const config = redisConfig();
      if (config) {
        result = await distributedRateLimit(
          redisClient(config),
          redisKey(config.namespace, "rate", key),
          limit,
          windowSeconds,
        );
      } else if (process.env.REDIS_RATE_LIMIT_REQUIRED === "true") {
        throw new Error("Redis required");
      } else {
        result = checkRateLimit({ key, limit, windowSeconds });
      }
    } catch {
      // A configured but unavailable security limiter must not fail open.
      throw new Error("Rate limiting temporarily unavailable; retry later.");
    }
    if (!result.success) throw new Error(`RATE_LIMIT_EXCEEDED:${result.retryAfterSec}`);
    return next();
  });
