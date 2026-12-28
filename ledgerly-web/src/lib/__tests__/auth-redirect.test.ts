import { describe, expect, it } from "vitest";
import { safeAuthRedirect } from "../auth-redirect";

describe("safe auth redirect", () => {
  it("retains internal routes, search and fragments", () => {
    expect(safeAuthRedirect("/sales?create=true#new")).toBe("/sales?create=true#new");
  });
  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/auth?mode=reset",
    "/api/neon/upload",
    "/\n/evil.example",
    undefined,
  ])("rejects unsafe redirect %s", (value) => {
    expect(safeAuthRedirect(value)).toBe("/business");
  });
});
