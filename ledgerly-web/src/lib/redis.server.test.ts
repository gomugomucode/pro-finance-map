import { describe, expect, it, vi } from "vitest";
import {
  cacheAside,
  distributedRateLimit,
  invalidateCache,
  redisClient,
  redisConfig,
  redisKey,
} from "./redis.server";
describe("server-only Redis", () => {
  const cfg = {
    UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
    UPSTASH_REDIS_REST_TOKEN: "fixture",
    REDIS_NAMESPACE: "qa-test",
  };
  it("rejects untrusted endpoints, incomplete configuration and namespaces", () => {
    expect(redisConfig({})).toBeNull();
    for (const url of [
      "http://example.upstash.io",
      "https://example.upstash.io.evil.test",
      "https://user:password@example.upstash.io",
      "https://example.upstash.io/path",
    ])
      expect(() => redisConfig({ ...cfg, UPSTASH_REDIS_REST_URL: url })).toThrow();
    expect(() => redisConfig({ ...cfg, REDIS_NAMESPACE: "" })).toThrow();
    expect(redisKey("qa", "catalog", "business-1")).not.toBe(
      redisKey("qa", "catalog", "business-2"),
    );
    expect(redisKey("qa", "catalog", "business-1")).not.toBe(
      redisKey("prod", "catalog", "business-1"),
    );
  });
  it("checks metadata cache, rejects invalid data, expires entries and invalidates", async () => {
    const load = vi.fn(async () => 42);
    const redis = vi.fn(async (cmd: (string | number)[]): Promise<unknown> =>
      cmd[0] === "GET" ? "42" : "OK",
    );
    const parse = (value: unknown) => {
      if (typeof value !== "number") throw Error("invalid");
      return value;
    };
    expect(await cacheAside(redis, "key", 30, load, parse)).toBe(42);
    expect(load).not.toHaveBeenCalled();
    redis.mockImplementation(async (cmd) => (cmd[0] === "GET" ? '"wrong"' : "OK"));
    expect(await cacheAside(redis, "key", 30, load, parse)).toBe(42);
    expect(redis).toHaveBeenCalledWith(["SET", "key", "42", "EX", 30]);
    await invalidateCache(redis, "key");
    expect(redis).toHaveBeenCalledWith(["DEL", "key"]);
    redis.mockRejectedValue(Error("outage"));
    expect(await cacheAside(redis, "key", 30, load, parse)).toBe(42);
    await expect(
      cacheAside(
        redis,
        "key",
        30,
        async () => {
          throw Error("db failure");
        },
        parse,
      ),
    ).rejects.toThrow("db failure");
  });
  it("uses atomic rate counters and rejects malformed responses", async () => {
    const redis = vi.fn(async () => [3, 20]);
    expect(await distributedRateLimit(redis, "rate", 2, 60)).toEqual({
      success: false,
      retryAfterSec: 20,
    });
    expect(redis).toHaveBeenCalledWith(["EVAL", expect.stringContaining("EXPIRE"), 1, "rate", 60]);
    redis.mockResolvedValue([1, -1]);
    await expect(distributedRateLimit(redis, "rate", 2, 60)).rejects.toThrow();
  });
  it("does not follow redirects or cache requests containing authorization", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ result: 1 })));
    expect(await redisClient(redisConfig(cfg)!, fetcher)(["GET", "key"])).toBe(1);
    expect(fetcher).toHaveBeenCalledWith(
      "https://example.upstash.io",
      expect.objectContaining({
        redirect: "error",
        cache: "no-store",
        headers: expect.objectContaining({ Authorization: "Bearer fixture" }),
      }),
    );
  });
});
