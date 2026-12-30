import { describe, expect, it } from "vitest";
import { authCallbackUrl, safeAuthRedirect } from "./auth-redirect";

describe("authentication redirect", () => {
  it("rejects external, home, authentication, and API redirect targets", () => {
    for (const value of [
      "/",
      "//evil.example",
      "https://evil.example",
      "/\\evil.example",
      "/api",
      "/api/secret",
      "/auth",
      "/auth/",
      "/%2f%2fevil.example",
      "/a/../auth",
    ]) {
      expect(safeAuthRedirect(value)).toBe("/business");
    }
  });
  it("uses the fixed allowlisted callback and preserves a legitimate destination", () => {
    const callback = new URL(authCallbackUrl("https://pro-finance-map.vercel.app"));
    expect(callback.origin).toBe("https://pro-finance-map.vercel.app");
    expect(callback.pathname).toBe("/auth");
    expect(callback.search).toBe("");
    expect(safeAuthRedirect("/sales?tab=due#items")).toBe("/sales?tab=due#items");
  });
});
