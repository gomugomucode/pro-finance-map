import { describe, expect, it } from "vitest";
import { proxyReviewAuth, reviewProxyConfig } from "./review-proxy.server";
const origin = "https://review.example.com";
const env = {
  VERCEL_ENV: "preview",
  VITE_NEON_REVIEW_ENABLED: "true",
  NEON_REVIEW_ORIGIN: origin,
  NEON_REVIEW_COOKIE_SECRET: "test-only-secret-".repeat(4),
  VITE_NEON_REVIEW_AUTH_URL:
    "https://ep-review.neonauth.c-6.ap-southeast-1.aws.neon.tech/neondb/auth",
  VITE_NEON_REVIEW_DATA_URL:
    "https://ep-review.apirest.c-6.ap-southeast-1.aws.neon.tech/neondb/rest/v1",
};
const req = (path = "get-session", options?: RequestInit, host = origin) =>
  new Request(host + "/api/auth/" + path, options);
const status = (r: ReturnType<typeof reviewProxyConfig>) =>
  r instanceof Response ? r.status : 200;
describe("isolated Neon review authentication proxy", () => {
  it("keeps production retired even if review flags are present", () =>
    expect(
      status(reviewProxyConfig(req(), "get-session", { ...env, VERCEL_ENV: "production" })),
    ).toBe(410));
  it("rejects missing secret, wrong host and cross-origin requests", () => {
    expect(
      status(reviewProxyConfig(req(), "get-session", { ...env, NEON_REVIEW_COOKIE_SECRET: "" })),
    ).toBe(503);
    expect(
      status(
        reviewProxyConfig(
          req("get-session", undefined, "https://other.example.com"),
          "get-session",
          env,
        ),
      ),
    ).toBe(403);
    expect(
      status(
        reviewProxyConfig(
          req("get-session", { headers: { Origin: "https://evil.example.com" } }),
          "get-session",
          env,
        ),
      ),
    ).toBe(403);
    expect(status(reviewProxyConfig(req("sign-out", { method: "POST" }), "sign-out", env))).toBe(
      403,
    );
  });
  it("allows only review endpoints and expected methods", () => {
    expect(status(reviewProxyConfig(req(), "get-session", env))).toBe(200);
    expect(status(reviewProxyConfig(req("admin/list-users"), "admin/list-users", env))).toBe(404);
    expect(
      status(
        reviewProxyConfig(
          req("token", { method: "POST", headers: { Origin: origin } }),
          "token",
          env,
        ),
      ),
    ).toBe(405);
  });
  it("rejects external callback, provider substitution and direct token injections", async () => {
    for (const body of [
      { provider: "google", callbackURL: "https://evil.example.com" },
      { provider: "github", callbackURL: origin + "/neon-review" },
      { provider: "google", callbackURL: origin + "/neon-review", idToken: { token: "anything" } },
    ]) {
      const result = await proxyReviewAuth(
        req("sign-in/social", {
          method: "POST",
          headers: { Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
        "sign-in/social",
        env,
      );
      expect(result.status).toBe(403);
      expect(result.headers.get("cache-control")).toBe("no-store");
    }
  });
});

it("allows Auth-only checkpoint without a Data API while blocking JWT and production", () => {
  const canary = { ...env, VITE_NEON_REVIEW_MODE: "auth-only", VITE_NEON_REVIEW_DATA_URL: "" };
  expect(status(reviewProxyConfig(req(), "get-session", canary))).toBe(200);
  expect(status(reviewProxyConfig(req("token"), "token", canary))).toBe(404);
  expect(status(reviewProxyConfig(req("admin/list-users"), "admin/list-users", canary))).toBe(404);
  expect(
    status(reviewProxyConfig(req(), "get-session", { ...canary, VERCEL_ENV: "production" })),
  ).toBe(410);
  expect(
    status(
      reviewProxyConfig(req(), "get-session", { ...canary, VITE_NEON_REVIEW_MODE: "invalid" }),
    ),
  ).toBe(503);
});

it("permits only an explicitly enabled production auth-only canary", () => {
  const canary = {
    ...env,
    VERCEL_ENV: "production",
    VITE_NEON_REVIEW_MODE: "auth-only",
    NEON_AUTH_CANARY_PRODUCTION: "true",
    VITE_NEON_REVIEW_DATA_URL: "",
  };
  expect(status(reviewProxyConfig(req(), "get-session", canary))).toBe(200);
  expect(status(reviewProxyConfig(req("token"), "token", canary))).toBe(404);
  expect(
    status(
      reviewProxyConfig(req(), "get-session", { ...canary, VITE_NEON_REVIEW_MODE: "migration" }),
    ),
  ).toBe(410);
  expect(
    status(reviewProxyConfig(req(), "get-session", { ...canary, NEON_AUTH_CANARY_PRODUCTION: "" })),
  ).toBe(410);
  expect(
    status(
      reviewProxyConfig(
        req("get-session", undefined, "https://evil.example.com"),
        "get-session",
        canary,
      ),
    ),
  ).toBe(403);
});
