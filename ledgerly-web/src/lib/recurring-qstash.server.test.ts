import { describe, it, expect, vi } from "vitest";
import { createHash } from "node:crypto";
import { SignJWT } from "jose";
import { handleRecurringQstash, recurringConfig } from "./recurring-qstash.server";

const destination = "https://review.example.test/api/jobs/recurring";
const host = "ep-review.c-6.ap-southeast-1.aws.neon.tech";
const current = "current-signing-key-for-test-only";
const next = "next-signing-key-for-testing-only";
const env = {
  RECURRING_WORKER_ENABLED: "true",
  RECURRING_WORKER_STAGE: "review",
  RECURRING_WORKER_DATABASE_URL:
    "postgresql://khataflow_recurring_worker:example@" + host + "/neondb?sslmode=verify-full",
  RECURRING_WORKER_EXPECTED_HOST: host,
  QSTASH_RECURRING_DESTINATION: destination,
  QSTASH_CURRENT_SIGNING_KEY: current,
  QSTASH_NEXT_SIGNING_KEY: next,
};
const body = '{"job":"recurring-v1"}';
async function sign(key = current, message = body, url = destination, expires = "5m") {
  return new SignJWT({ body: createHash("sha256").update(message).digest("base64url") })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("Upstash")
    .setSubject(url)
    .setIssuedAt()
    .setNotBefore("0s")
    .setExpirationTime(expires)
    .setJti("fixture-message")
    .sign(new TextEncoder().encode(key));
}
function request(signature?: string, data = body, url = destination) {
  return new Request(url, {
    method: "POST",
    body: data,
    headers: signature ? { "Upstash-Signature": signature } : {},
  });
}
const executor = () => vi.fn(async () => ({ enqueued: 1, posted: 1, skipped: 0, deferred: 0 }));
describe("review-only recurring QStash endpoint", () => {
  it("is disabled by default and rejects production or unsafe DB config", async () => {
    const run = executor();
    expect((await handleRecurringQstash(request(), {}, run)).status).toBe(404);
    expect(() => recurringConfig({ ...env, RECURRING_WORKER_STAGE: "production" })).toThrow();
    expect(() =>
      recurringConfig({
        ...env,
        RECURRING_WORKER_DATABASE_URL: env.RECURRING_WORKER_DATABASE_URL.replace(
          "khataflow_recurring_worker",
          "neondb_owner",
        ),
      }),
    ).toThrow();
    expect(() =>
      recurringConfig({
        ...env,
        RECURRING_WORKER_DATABASE_URL: env.RECURRING_WORKER_DATABASE_URL.replace(
          "verify-full",
          "disable",
        ),
      }),
    ).toThrow();
    expect(run).not.toHaveBeenCalled();
  });
  it("accepts current and rotating next keys, returns no sensitive details", async () => {
    const run = executor();
    for (const key of [current, next]) {
      const response = await handleRecurringQstash(request(await sign(key)), env, run);
      expect(response.status).toBe(204);
      expect(await response.text()).toBe("");
    }
    expect(run).toHaveBeenCalledTimes(2);
  });
  it("rejects unsigned, wrong signing key, replay to another URL, expired and tampered payload", async () => {
    const run = executor();
    for (const req of [
      request(),
      request(await sign("untrusted-signing-key-for-testing")),
      request(await sign(current, body, "https://other.example.test/api/jobs/recurring")),
      request(await sign(current, body, destination, "-1m")),
      request(await sign(current, '{"job":"different"}')),
    ])
      expect((await handleRecurringQstash(req, env, run)).status).toBe(401);
    expect(
      (
        await handleRecurringQstash(
          request(await sign(), body, "https://other.example.test/api/jobs/recurring"),
          env,
          run,
        )
      ).status,
    ).toBe(403);
    expect(
      (await handleRecurringQstash(request(await sign(), "x".repeat(129)), env, run)).status,
    ).toBe(413);
    expect(run).not.toHaveBeenCalled();
  });
  it("returns a retryable failure when the database worker fails", async () => {
    const run = executor().mockRejectedValue(new Error("private database error"));
    const response = await handleRecurringQstash(request(await sign()), env, run);
    expect(response.status).toBe(503);
    expect(await response.text()).toBe("");
  });
});
