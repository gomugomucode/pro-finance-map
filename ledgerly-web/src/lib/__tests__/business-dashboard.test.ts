import { describe, expect, it } from "vitest";
import {
  dashboardTotals,
  isPostedInvoice,
  pendingBusinessSetup,
  readCompleteDashboardRows,
} from "../business-dashboard";

describe("business dashboard integrity", () => {
  const lifetime = {
    totalSalesMinor: 1000,
    totalPurchasesMinor: null,
    totalExpensesMinor: 200,
    netProfitMinor: null,
  };
  const period = { ...lifetime, totalSalesMinor: 0 };
  it("does not substitute lifetime amounts while a period report is missing", () => {
    expect(dashboardTotals(true, undefined, lifetime)).toBeUndefined();
    expect(dashboardTotals(true, period, lifetime)).toEqual(period);
    expect(dashboardTotals(false, undefined, lifetime)).toEqual(lifetime);
  });
  it("includes only posted invoices in sales analytics", () => {
    for (const status of ["paid", "partial", "unpaid"]) {
      expect(isPostedInvoice({ sale_type: "invoice", status })).toBe(true);
    }
    for (const status of ["draft", "returned", "cancelled"]) {
      expect(isPostedInvoice({ sale_type: "invoice", status })).toBe(false);
    }
    expect(isPostedInvoice({ sale_type: "quotation", status: "paid" })).toBe(false);
    expect(isPostedInvoice({ sale_type: "return", status: "paid" })).toBe(false);
  });
  it("suggests only authorized and confirmed incomplete tasks for new businesses", () => {
    const blank = {
      productCount: 0,
      partyCount: 0,
      hasPostedInvoice: false,
      canAddProduct: true,
      canAddParty: true,
      canAddSale: true,
    };
    expect(pendingBusinessSetup(blank)).toEqual(["product", "party", "sale"]);
    expect(pendingBusinessSetup({ ...blank, productCount: 1, canAddParty: false })).toEqual([
      "sale",
    ]);
    expect(pendingBusinessSetup({ ...blank, partyCount: undefined, canAddSale: false })).toEqual([
      "product",
    ]);
    expect(pendingBusinessSetup({ ...blank, hasPostedInvoice: true })).toEqual([]);
    expect(pendingBusinessSetup({ ...blank, hasPostedInvoice: undefined })).toEqual([]);
  });
});

describe("complete dashboard reads", () => {
  it("collects each page without silently dropping records", async () => {
    const records = [1, 2, 3];
    expect(
      await readCompleteDashboardRows(
        async (from, to) => ({
          data: records.slice(from, to + 1),
          error: null,
          count: records.length,
        }),
        2,
        4,
      ),
    ).toEqual(records);
  });
  it("fails on query errors, incomplete pages, and changing record counts", async () => {
    await expect(
      readCompleteDashboardRows(async () => ({ data: null, error: "denied", count: null })),
    ).rejects.toThrow("complete");
    await expect(
      readCompleteDashboardRows(async () => ({ data: [1], error: null, count: 3 }), 2, 4),
    ).rejects.toThrow("Incomplete");
    await expect(
      readCompleteDashboardRows(
        async (from) => ({ data: [1, 2], error: null, count: from === 0 ? 4 : 3 }),
        2,
        4,
      ),
    ).rejects.toThrow("changed");
    await expect(
      readCompleteDashboardRows(async () => ({ data: [1, 2], error: null, count: 5 }), 2, 4),
    ).rejects.toThrow("limit");
  });
});
