/**
 * Decimal-safe business accounting, invoicing, inventory valuation,
 * party ledger, and financial reporting engine.
 * All monetary amounts are represented in integer minor units (e.g. paisa / cents).
 */

export interface InvoiceLineInput {
  productId?: string | null;
  itemName: string;
  quantity: number;
  unitPriceMinor: number;
  costPriceMinor?: number;
  discountMinor?: number;
  taxRateBps?: number; // basis points: 1300 = 13%
}

export interface ComputedInvoiceLine extends InvoiceLineInput {
  lineSubtotalMinor: number;
  lineTaxMinor: number;
  lineTotalMinor: number;
}

export interface InvoiceTotals {
  lines: ComputedInvoiceLine[];
  subtotalMinor: number;
  lineDiscountMinor: number;
  invoiceDiscountMinor: number;
  taxMinor: number;
  totalMinor: number;
  paidMinor: number;
  dueMinor: number;
  status: "paid" | "partial" | "unpaid";
}

export function computeLineTotals(line: InvoiceLineInput): ComputedInvoiceLine {
  if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
    throw new Error(`Invalid quantity for "${line.itemName}": must be > 0`);
  }
  const milliQuantity = Math.round(line.quantity * 1000);
  if (
    !Number.isSafeInteger(milliQuantity) ||
    Math.abs(line.quantity * 1000 - milliQuantity) > 1e-6 ||
    milliQuantity === 0
  ) {
    throw new Error("Quantity must have at most three decimal places.");
  }
  if (!Number.isSafeInteger(line.unitPriceMinor) || line.unitPriceMinor < 0) {
    throw new Error(
      `Invalid unit price for "${line.itemName}": must be non-negative integer minor units`,
    );
  }
  const discount = Math.max(0, Math.round(line.discountMinor ?? 0));
  const taxBps = Math.max(0, Math.min(10_000, Math.round(line.taxRateBps ?? 0)));
  // Match PostgreSQL numeric(14,3) half-up rounding rather than binary floating-point.
  const gross = Number((BigInt(milliQuantity) * BigInt(line.unitPriceMinor) + 500n) / 1000n);
  if (
    !Number.isSafeInteger(gross) ||
    !Number.isSafeInteger(discount) ||
    !Number.isInteger(taxBps)
  ) {
    throw new Error("Invoice line exceeds supported monetary precision.");
  }
  const lineSubtotalMinor = Math.max(0, gross - discount);
  const lineTaxMinor = Number((BigInt(lineSubtotalMinor) * BigInt(taxBps) + 5000n) / 10000n);
  const lineTotalMinor = lineSubtotalMinor + lineTaxMinor;
  if (!Number.isSafeInteger(lineTotalMinor))
    throw new Error("Invoice line exceeds supported monetary precision.");

  return {
    ...line,
    discountMinor: discount,
    taxRateBps: taxBps,
    lineSubtotalMinor,
    lineTaxMinor,
    lineTotalMinor,
  };
}

export function computeInvoiceTotals(
  items: InvoiceLineInput[],
  opts: { invoiceDiscountMinor?: number; paidMinor?: number } = {},
): InvoiceTotals {
  if (items.length === 0) {
    throw new Error("Invoice must contain at least one line item.");
  }
  const lines = items.map(computeLineTotals);
  const subtotalMinor = lines.reduce((sum, l) => sum + l.lineSubtotalMinor, 0);
  const lineDiscountMinor = lines.reduce((sum, l) => sum + (l.discountMinor ?? 0), 0);
  const taxMinor = lines.reduce((sum, l) => sum + l.lineTaxMinor, 0);
  const invoiceDiscountMinor = Math.max(0, Math.round(opts.invoiceDiscountMinor ?? 0));
  const totalMinor = Math.max(0, subtotalMinor - invoiceDiscountMinor + taxMinor);
  const paidMinor = Math.max(0, Math.round(opts.paidMinor ?? 0));

  if (paidMinor > totalMinor) {
    throw new Error("Paid amount cannot exceed invoice total.");
  }

  const dueMinor = totalMinor - paidMinor;
  const status: "paid" | "partial" | "unpaid" =
    dueMinor === 0 ? "paid" : paidMinor > 0 ? "partial" : "unpaid";

  return {
    lines,
    subtotalMinor,
    lineDiscountMinor,
    invoiceDiscountMinor,
    taxMinor,
    totalMinor,
    paidMinor,
    dueMinor,
    status,
  };
}

export interface PartyLedgerEntryInput {
  id: string;
  entryType:
    | "opening"
    | "sale"
    | "sale_return"
    | "purchase"
    | "purchase_return"
    | "payment_in"
    | "payment_out"
    | "adjustment";
  debitMinor: number;
  creditMinor: number;
  occurredAt: string;
  note?: string | null;
}

export interface ComputedPartyLedgerRow extends PartyLedgerEntryInput {
  runningBalanceMinor: number;
}

/**
 * Computes running receivable/payable balance chronologically.
 * Positive = customer owes business (Receivable); Negative = business owes supplier (Payable).
 */
export function computePartyLedgerRunningBalances(
  openingSignedMinor: number,
  entries: PartyLedgerEntryInput[],
): { rows: ComputedPartyLedgerRow[]; closingBalanceMinor: number } {
  const sorted = [...entries].sort(
    (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime(),
  );
  let running = openingSignedMinor;
  const rows: ComputedPartyLedgerRow[] = sorted.map((entry) => {
    running = running + entry.debitMinor - entry.creditMinor;
    return { ...entry, runningBalanceMinor: running };
  });
  return { rows, closingBalanceMinor: running };
}

export interface StockValuationItem {
  id: string;
  name: string;
  currentStock: number;
  purchasePriceMinor: number;
  sellingPriceMinor: number;
  minStockThreshold: number;
}

export function computeInventoryValuation(products: StockValuationItem[]) {
  let totalCostValueMinor = 0;
  let totalRetailValueMinor = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  for (const p of products) {
    const qty = Math.max(0, Number(p.currentStock));
    totalCostValueMinor += Math.round(qty * p.purchasePriceMinor);
    totalRetailValueMinor += Math.round(qty * p.sellingPriceMinor);
    if (qty <= 0) outOfStockCount += 1;
    else if (qty <= p.minStockThreshold) lowStockCount += 1;
  }

  return {
    totalProducts: products.length,
    totalCostValueMinor,
    totalRetailValueMinor,
    potentialGrossMarginMinor: totalRetailValueMinor - totalCostValueMinor,
    lowStockCount,
    outOfStockCount,
  };
}

export interface ProfitAndLossInput {
  sales: { totalMinor: number; status: string; cogsMinor?: number; taxMinor?: number }[];
  purchases: { totalMinor: number; status: string }[];
  expenses: { amountMinor: number }[];
}

export function computeProfitAndLoss(input: ProfitAndLossInput) {
  const validSales = input.sales.filter(
    (s) => s.status !== "cancelled" && s.status !== "returned" && s.status !== "draft",
  );
  const validPurchases = input.purchases.filter(
    (p) => p.status !== "cancelled" && p.status !== "returned",
  );

  const totalSalesMinor = validSales.reduce((s, x) => s + x.totalMinor, 0);
  const totalPurchasesMinor = validPurchases.reduce((s, x) => s + x.totalMinor, 0);
  const costsComplete = validSales.every((s) => s.cogsMinor !== undefined);
  const totalCogsMinor = costsComplete
    ? validSales.reduce((sum, x) => sum + (x.cogsMinor ?? 0), 0)
    : null;
  const totalSalesTaxMinor = validSales.reduce((sum, x) => sum + (x.taxMinor ?? 0), 0);
  const totalExpensesMinor = input.expenses.reduce((s, x) => s + x.amountMinor, 0);

  // Purchasing inventory is not the same as consuming it. Missing cost
  // snapshots make profit unknown, rather than zero or purchase-based.
  const grossProfitMinor =
    totalCogsMinor === null ? null : totalSalesMinor - totalSalesTaxMinor - totalCogsMinor;
  const netProfitMinor = grossProfitMinor === null ? null : grossProfitMinor - totalExpensesMinor;

  return {
    totalSalesMinor,
    totalPurchasesMinor,
    totalCogsMinor,
    totalSalesTaxMinor,
    totalExpensesMinor,
    grossProfitMinor,
    netProfitMinor,
  };
}

export function formatNepaliNumber(amountMinor: number, currency = "NPR", decimals = 2): string {
  const major = amountMinor / Math.pow(10, decimals);
  const abs = Math.abs(major);
  const locale = currency === "NPR" || currency === "INR" ? "en-IN" : "en-US";
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(abs);
  const symbol = currency === "NPR" ? "रू " : currency === "INR" ? "₹" : `${currency} `;
  return `${major < 0 ? "-" : ""}${symbol}${formatted}`;
}
