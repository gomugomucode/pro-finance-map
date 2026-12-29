import { describe, expect, it } from "vitest";
import { fiscalPeriod } from "../fiscal-period";

describe("fiscal reporting periods", () => {
  it("uses the configured start month, including before the next year begins", () => {
    expect(fiscalPeriod(4, new Date("2026-03-31T23:59:59Z"))).toEqual({
      from: "2025-04-01",
      to: "2026-03-31",
    });
    expect(fiscalPeriod(4, new Date("2026-04-01T00:00:00Z"))).toEqual({
      from: "2026-04-01",
      to: "2027-03-31",
    });
  });
  it("handles January, leap years, and previous periods", () => {
    expect(fiscalPeriod(1, new Date("2026-12-29"), -1)).toEqual({
      from: "2025-01-01",
      to: "2025-12-31",
    });
    expect(fiscalPeriod(3, new Date("2024-01-01"))).toEqual({
      from: "2023-03-01",
      to: "2024-02-29",
    });
    expect(() => fiscalPeriod(13)).toThrow();
  });
});
