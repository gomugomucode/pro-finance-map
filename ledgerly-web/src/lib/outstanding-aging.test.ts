import { describe, expect, it } from "vitest";
import {
  agingBucket,
  agingTotals,
  calendarDate,
  isOverdue,
  nepalToday,
  type AgingDocument,
} from "./outstanding-aging";
describe("outstanding aging", () => {
  it("uses exact Nepal calendar dates and rejects invalid dates", () => {
    expect(nepalToday(new Date("2026-12-29T18:15:00Z"))).toBe("2026-12-30");
    expect(calendarDate.safeParse("2024-02-29").success).toBe(true);
    expect(calendarDate.safeParse("2025-02-29").success).toBe(false);
    expect(calendarDate.safeParse("2026-01-32").success).toBe(false);
    expect(calendarDate.safeParse("2026-12-29T00:00:00Z").success).toBe(false);
  });
  it("uses mutually exclusive inclusive aging boundaries, due today is not overdue", () => {
    const date = "2026-04-01";
    expect(
      [
        "2026-04-02",
        "2026-04-01",
        "2026-03-31",
        "2026-03-02",
        "2026-03-01",
        "2026-01-31",
        "2026-01-30",
        "2026-01-01",
        "2025-12-31",
        null,
      ].map((d) => agingBucket(d, date)),
    ).toEqual([
      "not_due",
      "not_due",
      "1_30",
      "1_30",
      "31_60",
      "31_60",
      "61_90",
      "61_90",
      "90_plus",
      "undated",
    ]);
  });
  it("does not mark paid, returned or quotation balances overdue", () => {
    const doc = { due_date: "2026-01-01", due_minor: 100, status: "partial", sale_type: "invoice" };
    expect(isOverdue(doc, "2026-01-02")).toBe(true);
    expect(isOverdue({ ...doc, status: "paid" }, "2026-01-02")).toBe(false);
    expect(isOverdue({ ...doc, sale_type: "quotation" }, "2026-01-02")).toBe(false);
    expect(isOverdue({ ...doc, due_minor: 0 }, "2026-01-02")).toBe(false);
  });
  it("adds outstanding money without floating point rounding", () => {
    const row: AgingDocument = {
      id: "00000000-0000-0000-0000-000000000001",
      number: "INV-1",
      party: "Demo",
      kind: "receivable",
      amount_minor: "9007199254740993",
      due_date: null,
    };
    expect(agingTotals([row, { ...row, amount_minor: "2" }], "2026-01-01").undated).toBe(
      9007199254740995n,
    );
  });
});
