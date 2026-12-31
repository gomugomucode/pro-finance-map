import { describe, it, expect } from "vitest";
import { matchesSaleFilter, matchesStockFilter, nepalBusinessDate } from "../business-list-filters";
describe("accounting list views", () => {
  it("does not treat quotes, drafts or reversals as outstanding invoices", () => {
    const partial = {
      sale_type: "invoice",
      status: "partial",
      due_minor: 100,
      due_date: "2026-12-28",
    };
    expect(matchesSaleFilter(partial, "partial", "due", "2026-12-30")).toBe(true);
    expect(matchesSaleFilter(partial, "partial", "overdue", "2026-12-30")).toBe(true);
    for (const sale of [
      { ...partial, sale_type: "quotation", status: "draft" },
      { ...partial, status: "returned" },
      { ...partial, status: "cancelled" },
    ]) {
      expect(matchesSaleFilter(sale, sale.status, "due", "2026-12-30")).toBe(false);
    }
    expect(
      matchesSaleFilter(
        { ...partial, sale_type: "quotation", status: "draft" },
        "converted",
        "draft",
        "2026-12-30",
      ),
    ).toBe(false);
  });
  it("uses Nepal midnight for sales date filtering", () => {
    expect(nepalBusinessDate("2026-12-29T18:30:00Z")).toBe("2026-12-30");
  });
  it("separates low, out-of-stock and untracked catalog items", () => {
    const p = { track_inventory: true, current_stock: 2, min_stock_threshold: 3 };
    expect(matchesStockFilter(p, "low")).toBe(true);
    expect(matchesStockFilter({ ...p, current_stock: 0 }, "out")).toBe(true);
    expect(matchesStockFilter({ ...p, current_stock: 0 }, "low")).toBe(false);
    expect(matchesStockFilter({ ...p, track_inventory: false, current_stock: 0 }, "out")).toBe(
      false,
    );
    expect(matchesStockFilter({ ...p, track_inventory: false }, "untracked")).toBe(true);
  });
});
