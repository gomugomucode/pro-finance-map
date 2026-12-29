import { describe, it, expect } from "vitest";
import { adToBs, bsToAd, bsFiscalToDate } from "./bikram-sambat";
describe("bounded Bikram Sambat conversion", () => {
  it("cross-checks year, fiscal and month boundaries", () => {
    expect(bsToAd("2082-01-01")).toBe("2025-04-14");
    expect(bsToAd("२०८३-०४-०१")).toBe("2026-07-17");
    expect(bsToAd("2083-06-31")).toBe("2026-10-17");
    expect(adToBs("2026-10-18")).toBe("2083-07-01");
    expect(adToBs("2027-04-13")).toBe("2083-12-30");
  });
  it("round trips every supported day", () => {
    for (let d = Date.parse("2025-04-14"); d <= Date.parse("2027-04-13"); d += 86400000) {
      const ad = new Date(d).toISOString().slice(0, 10);
      expect(bsToAd(adToBs(ad))).toBe(ad);
    }
  });
  it("rejects invalid and unsupported dates", () => {
    for (const value of ["2083-09-31", "2083-13-01", "2084-01-01", "2083-04-00", "2083-4-1"])
      expect(() => bsToAd(value)).toThrow();
    expect(() => adToBs("2027-04-14")).toThrow();
  });
  it("uses Nepal civil day and actual BS fiscal start", () => {
    const today = new Date("2026-07-16T18:15:00Z");
    expect(bsFiscalToDate(today)).toEqual({
      from: "2026-07-17",
      to: "2026-07-17",
      label: "2083/84 BS",
    });
    expect(bsFiscalToDate(today, true)).toEqual({
      from: "2025-07-17",
      to: "2026-07-16",
      label: "2082/83 BS",
    });
  });
});
