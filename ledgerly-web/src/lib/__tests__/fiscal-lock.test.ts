import { describe, expect, it } from "vitest";
import { completedFiscalBoundaries, validateFiscalLockConfirmation } from "../fiscal-lock";

describe("fiscal posting lock controls", () => {
  it("offers only completed Gregorian fiscal boundaries", () => {
    const now = new Date("2026-12-29T00:00:00Z");
    expect(completedFiscalBoundaries(7, null, now)[0]).toEqual({
      from: "2025-07-01",
      to: "2026-06-30",
    });
    expect(completedFiscalBoundaries(7, "2026-06-30", now)).toEqual([]);
    expect(completedFiscalBoundaries(7, "2025-06-30", now)).toHaveLength(1);
  });
  it("does not offer the current fiscal year at a year boundary", () => {
    expect(completedFiscalBoundaries(1, null, new Date("2027-01-01T00:00:00Z"))[0].to).toBe(
      "2026-12-31",
    );
  });
  it("requires deliberate confirmation and an audit reason", () => {
    expect(validateFiscalLockConfirmation("lock", "LOCK", "  Reviewed ledger  ")).toBe(
      "Reviewed ledger",
    );
    expect(() => validateFiscalLockConfirmation("lock", "REOPEN", "Reviewed")).toThrow("LOCK");
    expect(() => validateFiscalLockConfirmation("reopen", "REOPEN", "no")).toThrow("reason");
  });
});
