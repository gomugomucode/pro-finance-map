export type DashboardTotals = {
  totalSalesMinor: number;
  totalPurchasesMinor: number | null;
  totalExpensesMinor: number;
  netProfitMinor: number | null;
};

/** A quotation, return record or unposted invoice is not a completed sale. */
export function isPostedInvoice(sale: { sale_type: string; status: string }) {
  return sale.sale_type === "invoice" && ["paid", "partial", "unpaid"].includes(sale.status);
}

/** Never substitute lifetime figures for a selected report period. */
export function dashboardTotals(
  canViewReports: boolean,
  report: DashboardTotals | undefined,
  lifetime: DashboardTotals,
): DashboardTotals | undefined {
  return canViewReports ? report : lifetime;
}

export type SetupStep = "product" | "party" | "sale";

/** Only show verified incomplete tasks that the current role can actually perform. */
export function pendingBusinessSetup(input: {
  productCount?: number;
  partyCount?: number;
  hasPostedInvoice?: boolean;
  canAddProduct: boolean;
  canAddParty: boolean;
  canAddSale: boolean;
}): SetupStep[] {
  // An established business should not see a new-business checklist.
  if (input.hasPostedInvoice !== false) return [];
  const steps: SetupStep[] = [];
  if (input.canAddProduct && input.productCount === 0) steps.push("product");
  if (input.canAddParty && input.partyCount === 0) steps.push("party");
  if (input.canAddSale) steps.push("sale");
  return steps;
}

/** Collect complete pages or fail; do not turn partial financial reads into totals. */
export async function readCompleteDashboardRows<T>(
  readPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown; count: number | null }>,
  pageSize = 500,
  maxRows = 20000,
): Promise<T[]> {
  const rows: T[] = [];
  let expectedCount: number | null = null;
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error, count } = await readPage(offset, offset + pageSize - 1);
    if (error || !data || count == null) throw new Error("Unable to load complete dashboard.");
    if (count > maxRows) throw new Error("Dashboard exceeds record limit; use a filtered report.");
    if (expectedCount !== null && count !== expectedCount)
      throw new Error("Dashboard data changed. Retry.");
    expectedCount = count;
    rows.push(...data);
    if (rows.length === count) return rows;
    if (data.length !== pageSize || rows.length > count)
      throw new Error("Incomplete dashboard. Retry.");
  }
  throw new Error("Dashboard exceeds record limit; use a filtered report.");
}
