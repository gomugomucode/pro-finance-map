import { describe, expect, it } from "vitest";
import { nepalReportPreset, nepalReportRange, documentTaxSummary } from "./nepal-reporting";
import {
  businessWriteInput,
  readBusinessWrite,
  storeBusinessWrite,
  clearPendingBusinessWrites,
  hasPendingBusinessWrite,
} from "./business-write-sync";
const user = "00000000-0000-4000-8000-000000000001",
  business = "00000000-0000-4000-8000-000000000002";
const payload = { business_id: business, title: "Test", amount_minor: 100, payment_method: "cash" };
function storage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      m.set(k, v);
    },
    key: (i) => Array.from(m.keys())[i] ?? null,
    removeItem: (k) => {
      m.delete(k);
    },
  };
}
describe("Nepal report dates", () => {
  it("uses local midnight and local month/year", () => {
    expect(nepalReportRange("2026-12-29", "2026-12-29")).toEqual({
      from: "2026-12-28T18:15:00.000Z",
      to: "2026-12-29T18:14:59.999Z",
    });
    expect(nepalReportPreset("month", new Date("2026-12-31T18:15:00Z"))).toEqual({
      from: "2027-01-01",
      to: "2027-01-01",
    });
    expect(nepalReportPreset("fiscal", new Date("2026-06-30T18:15:00Z"), 7)).toEqual({
      from: "2026-07-01",
      to: "2027-06-30",
    });
    expect(() => nepalReportRange("2026-02-30", "")).toThrow();
  });
  it("excludes reversed documents and rejects unsafe money", () => {
    expect(
      documentTaxSummary([
        { status: "paid", total_minor: 11300, tax_minor: 1300 },
        { status: "returned", total_minor: 11300, tax_minor: 1300 },
      ]),
    ).toEqual({ count: 1, tax: 1300, net: 10000 });
    expect(() =>
      documentTaxSummary([{ status: "paid", total_minor: 100, tax_minor: 101 }]),
    ).toThrow();
  });
});
describe("pending business write", () => {
  it("preserves one request identity, scopes by actor and kind, clears on logout", () => {
    const s = storage();
    const w = businessWriteInput.parse({
      kind: "expense",
      user_id: user,
      request_id: user,
      payload,
    });
    storeBusinessWrite(s, w);
    expect(readBusinessWrite(s, user, business, "expense")).toEqual(w);
    expect(readBusinessWrite(s, business, business, "expense")).toBeNull();
    expect(readBusinessWrite(s, user, business, "purchase")).toBeNull();
    expect(hasPendingBusinessWrite(s)).toBe(true);
    clearPendingBusinessWrites(s);
    expect(hasPendingBusinessWrite(s)).toBe(false);
  });
  it("rejects client posting timestamp", () =>
    expect(() =>
      businessWriteInput.parse({
        kind: "expense",
        user_id: user,
        request_id: user,
        payload: { ...payload, occurred_at: "2026-01-01" },
      }),
    ).toThrow());
});
