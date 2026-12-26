import { describe, it, expect } from "vitest";
import {
  computeInventoryValuation,
  computeInvoiceTotals,
  computeLineTotals,
  computePartyLedgerRunningBalances,
  computeProfitAndLoss,
  formatNepaliNumber,
} from "../business-accounting";
import { hasPermission, ROLE_PERMISSION_PRESETS } from "../business-permissions";
import { createSaleInput, partyPaymentInput, stockAdjustmentInput } from "../business-schemas";

describe("Business Accounting Engine", () => {
  it("computes multi-item invoice totals with discounts, VAT, and partial payments", () => {
    const line1 = computeLineTotals({
      itemName: "Basmati Rice",
      quantity: 2,
      unitPriceMinor: 250000, // 2500.00
      discountMinor: 10000, // 100.00
      taxRateBps: 1300, // 13%
    });
    expect(line1.lineSubtotalMinor).toBe(490000);
    expect(line1.lineTaxMinor).toBe(63700);
    expect(line1.lineTotalMinor).toBe(553700);

    const inv = computeInvoiceTotals(
      [
        {
          itemName: "Basmati Rice",
          quantity: 2,
          unitPriceMinor: 250000,
          discountMinor: 10000,
          taxRateBps: 1300,
        },
        {
          itemName: "Mustard Oil",
          quantity: 3,
          unitPriceMinor: 30000,
          taxRateBps: 0,
        },
      ],
      { invoiceDiscountMinor: 3700, paidMinor: 300000 },
    );

    expect(inv.subtotalMinor).toBe(580000);
    expect(inv.taxMinor).toBe(63700);
    expect(inv.totalMinor).toBe(640000);
    expect(inv.paidMinor).toBe(300000);
    expect(inv.dueMinor).toBe(340000);
    expect(inv.status).toBe("partial");
  });

  it("rejects overpayment and invalid quantities", () => {
    expect(() =>
      computeInvoiceTotals([{ itemName: "Item", quantity: 1, unitPriceMinor: 10000 }], {
        paidMinor: 15000,
      }),
    ).toThrow("Paid amount cannot exceed invoice total.");

    expect(() =>
      computeLineTotals({ itemName: "Item", quantity: 0, unitPriceMinor: 1000 }),
    ).toThrow();
  });

  it("maintains chronological party ledger running balances", () => {
    const ledger = computePartyLedgerRunningBalances(50000, [
      {
        id: "2",
        entryType: "payment_in",
        debitMinor: 0,
        creditMinor: 120000,
        occurredAt: "2026-02-02T10:00:00Z",
      },
      {
        id: "1",
        entryType: "sale",
        debitMinor: 200000,
        creditMinor: 0,
        occurredAt: "2026-02-01T10:00:00Z",
      },
    ]);

    expect(ledger.rows.map((r) => r.id)).toEqual(["1", "2"]);
    expect(ledger.rows[0].runningBalanceMinor).toBe(250000);
    expect(ledger.closingBalanceMinor).toBe(130000);
  });

  it("computes inventory valuation and low-stock counts", () => {
    const val = computeInventoryValuation([
      {
        id: "1",
        name: "A",
        currentStock: 10,
        purchasePriceMinor: 10000,
        sellingPriceMinor: 15000,
        minStockThreshold: 5,
      },
      {
        id: "2",
        name: "B",
        currentStock: 3,
        purchasePriceMinor: 20000,
        sellingPriceMinor: 25000,
        minStockThreshold: 5,
      },
      {
        id: "3",
        name: "C",
        currentStock: 0,
        purchasePriceMinor: 5000,
        sellingPriceMinor: 8000,
        minStockThreshold: 2,
      },
    ]);
    expect(val.totalCostValueMinor).toBe(160000);
    expect(val.totalRetailValueMinor).toBe(225000);
    expect(val.potentialGrossMarginMinor).toBe(65000);
    expect(val.lowStockCount).toBe(1);
    expect(val.outOfStockCount).toBe(1);
  });

  it("calculates P&L ignoring cancelled, returned, and draft documents", () => {
    const pnl = computeProfitAndLoss({
      sales: [
        { totalMinor: 500000, status: "paid", cogsMinor: 300000 },
        { totalMinor: 200000, status: "returned", cogsMinor: 120000 },
        { totalMinor: 100000, status: "draft" },
      ],
      purchases: [{ totalMinor: 350000, status: "paid" }],
      expenses: [{ amountMinor: 50000 }],
    });
    expect(pnl.totalSalesMinor).toBe(500000);
    expect(pnl.grossProfitMinor).toBe(200000);
    expect(pnl.netProfitMinor).toBe(150000);
  });

  it("uses zero COGS as a real cost and excludes sales tax from profit", () => {
    const p = computeProfitAndLoss({
      sales: [{ totalMinor: 11300, taxMinor: 1300, cogsMinor: 0, status: "paid" }],
      purchases: [{ totalMinor: 5000, status: "paid" }],
      expenses: [],
    });
    expect(p.grossProfitMinor).toBe(10000);
    expect(p.totalCogsMinor).toBe(0);
  });

  it("does not substitute purchases for missing cost snapshots", () => {
    const p = computeProfitAndLoss({
      sales: [{ totalMinor: 10000, status: "paid" }],
      purchases: [{ totalMinor: 5000, status: "paid" }],
      expenses: [],
    });
    expect(p.netProfitMinor).toBeNull();
  });

  it("formats Nepali rupee amounts with South Asian lakh/crore grouping", () => {
    expect(formatNepaliNumber(123456700, "NPR")).toBe("रू 12,34,567.00");
  });
});

describe("RBAC Permissions & Zod Validation", () => {
  it("restricts cashiers from profit margins, staff management, and settings", () => {
    const cashierPerms = ROLE_PERMISSION_PRESETS.cashier;
    expect(hasPermission(cashierPerms, "sales:write")).toBe(true);
    expect(hasPermission(cashierPerms, "profits:view")).toBe(false);
    expect(hasPermission(cashierPerms, "staff:manage")).toBe(false);
    expect(hasPermission(cashierPerms, "settings:manage")).toBe(false);
  });

  it("validates business input schemas strictly", () => {
    expect(() =>
      createSaleInput.parse({
        business_id: "00000000-0000-0000-0000-000000000001",
        items: [],
      }),
    ).toThrow();

    expect(() =>
      partyPaymentInput.parse({
        business_id: "00000000-0000-0000-0000-000000000001",
        party_id: "00000000-0000-0000-0000-000000000002",
        direction: "in",
        amount_minor: 0,
      }),
    ).toThrow();

    expect(() =>
      stockAdjustmentInput.parse({
        business_id: "00000000-0000-0000-0000-000000000001",
        product_id: "00000000-0000-0000-0000-000000000002",
        direction: "in",
        quantity: -5,
      }),
    ).toThrow();
  });
});
