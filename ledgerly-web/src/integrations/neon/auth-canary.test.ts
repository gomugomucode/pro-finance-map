import { describe, expect, it } from "vitest";
import { classifyCanarySession, createAuthCanary } from "./auth-canary";

const config = {
  enabled: true,
  mode: "auth-only",
  authUrl: "https://ep-review.neonauth.c-6.ap-southeast-1.aws.neon.tech/neondb/auth",
  origin: "https://review.example.com",
};
describe("authentication-only canary", () => {
  it("uses native Neon auth SDK only for an explicit HTTPS mode", () => {
    expect(typeof createAuthCanary(config).signIn.social).toBe("function");
    expect(() => createAuthCanary({ ...config, enabled: false })).toThrow();
    expect(() => createAuthCanary({ ...config, mode: "migration" })).toThrow();
    expect(() => createAuthCanary({ ...config, origin: "http://review.example.com" })).toThrow();
    expect(() =>
      createAuthCanary({ ...config, authUrl: "https://review.example.com/auth" }),
    ).toThrow();
  });
  it("distinguishes verified sessions, unverified email, signed-out and malformed responses", () => {
    const data = {
      session: { id: "fixture-session", userId: "fixture-user" },
      user: { id: "fixture-user", emailVerified: true },
    };
    expect(classifyCanarySession({ data, error: null })).toBe("session-verified");
    expect(
      classifyCanarySession({
        data: { ...data, user: { ...data.user, emailVerified: false } },
        error: null,
      }),
    ).toBe("email-unverified");
    expect(classifyCanarySession({ data: null, error: null })).toBe("signed-out");
    expect(classifyCanarySession({ data, error: { message: "failure" } })).toBe("error");
    expect(classifyCanarySession({ data: { user: data.user }, error: null })).toBe("error");
    expect(
      classifyCanarySession({
        data: { ...data, session: { ...data.session, userId: "other" } },
        error: null,
      }),
    ).toBe("error");
    expect(classifyCanarySession(undefined)).toBe("error");
  });
});
