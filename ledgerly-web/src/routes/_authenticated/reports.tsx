import { VatRateReview } from "@/components/VatRateReview";
import { VatReviewRegister } from "@/components/VatReviewRegister";
import { BsReportFilter } from "@/components/BsReportFilter";
import { OutstandingAging } from "@/components/OutstandingAging";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useBusiness } from "@/hooks/useBusiness";
import { nepalReportPreset, nepalReportRange, documentTaxSummary } from "@/lib/nepal-reporting";
import { downloadCsvFile } from "@/lib/csv-export";
import { getBusinessReports, getBusinessPeriodControl } from "@/lib/finance.functions";
import { formatNepaliNumber } from "@/lib/business-accounting";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { DataColumn, DataTable, EmptyState, KpiCard, StatusBadge } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, Download, FileSpreadsheet, Printer } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export const Route = createFileRoute("/_authenticated/reports")({
  component: ReportsRoute,
});

function ReportsRoute() {
  return (
    <BusinessPageShell
      title="Reports & Analytics"
      subtitle="Live financial statements, inventory valuation, stock movements, party balances, and cash flow."
      requiredPermission="reports:view"
    >
      {({ businessId, currency, can }) => (
        <Tabs key={businessId} defaultValue="financial" className="space-y-4">
          <TabsList className="no-print">
            <TabsTrigger value="financial">Financial reports</TabsTrigger>
            <TabsTrigger value="aging">Outstanding aging</TabsTrigger>
          </TabsList>
          <TabsContent value="financial">
            <ReportsContent
              businessId={businessId}
              currency={currency}
              canExport={can("reports:export")}
            />
          </TabsContent>
          <TabsContent value="aging">
            <OutstandingAging
              businessId={businessId}
              currency={currency}
              canExport={can("reports:export")}
            />
          </TabsContent>
        </Tabs>
      )}
    </BusinessPageShell>
  );
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  downloadCsvFile(filename, [headers, ...rows]);
}

function ReportsContent({
  businessId,
  currency,
  canExport,
}: {
  businessId: string;
  currency: string;
  canExport: boolean;
}) {
  const { settings } = useBusiness();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("pnl");

  const applyPreset = (
    preset: "today" | "week" | "month" | "year" | "fiscal" | "previous fiscal" | "all",
  ) => {
    if ((preset === "fiscal" || preset === "previous fiscal") && !settings) return;
    const period = nepalReportPreset(preset, new Date(), settings?.fiscal_year_start_month);
    setFrom(period.from);
    setTo(period.to);
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["business_reports", businessId, from, to],
    queryFn: () =>
      getBusinessReports({
        data: {
          business_id: businessId,
          ...nepalReportRange(from, to),
        },
      }),
  });

  const periodControl = useQuery({
    queryKey: ["business_period_control", businessId, "status"],
    queryFn: () => getBusinessPeriodControl({ data: { business_id: businessId } }),
  });

  const summaryChartData = useMemo(() => {
    if (!data) return [];
    return [
      { name: "Sales", amount: data.pnl.totalSalesMinor / 100 },
      { name: "Purchases", amount: (data.pnl.totalPurchasesMinor ?? 0) / 100 },
      { name: "Expenses", amount: data.pnl.totalExpensesMinor / 100 },
      { name: "Net Profit", amount: (data.pnl.netProfitMinor ?? 0) / 100 },
    ];
  }, [data]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <KpiCard key={i} label="" value="" loading />
          ))}
        </div>
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <EmptyState
        icon={<AlertTriangle className="h-5 w-5 text-warning" />}
        title="Unable to load business reports"
        description="Connect a Supabase database or check your backend environment configuration, then retry."
        action={
          <Button type="button" size="sm" variant="outline" onClick={() => refetch()}>
            Retry Reports
          </Button>
        }
      />
    );
  }

  let tax: {
    sales: ReturnType<typeof documentTaxSummary>;
    purchases: ReturnType<typeof documentTaxSummary>;
  } | null = null;
  try {
    tax = { sales: documentTaxSummary(data.sales), purchases: documentTaxSummary(data.purchases) };
  } catch {
    /* Do not silently convert invalid monetary data to zero. */
  }
  const exportCurrentTab = () => {
    if (activeTab === "vat") return;
    if (activeTab === "sales") {
      downloadCsv(
        "sales-report.csv",
        ["Invoice", "Customer", "Date", "Status", "Total", "Paid", "Due"],
        data.sales.map((s: any) => [
          s.invoice_number,
          s.parties?.name || "Walk-in",
          s.issued_at,
          s.status,
          s.total_minor / 100,
          s.paid_minor / 100,
          s.due_minor / 100,
        ]),
      );
    } else if (activeTab === "purchases") {
      downloadCsv(
        "purchases-report.csv",
        ["Bill", "Supplier", "Date", "Status", "Total", "Paid", "Due"],
        data.purchases.map((p: any) => [
          p.bill_number,
          p.parties?.name || "Cash",
          p.billed_at,
          p.status,
          p.total_minor / 100,
          p.paid_minor / 100,
          p.due_minor / 100,
        ]),
      );
    } else if (activeTab === "expenses") {
      downloadCsv(
        "expenses-report.csv",
        ["Date", "Title", "Category", "Method", "Amount"],
        data.expenses.map((e: any) => [
          e.occurred_at,
          e.title,
          e.expense_categories?.name || "General",
          e.payment_method,
          e.amount_minor / 100,
        ]),
      );
    } else if (activeTab === "valuation") {
      downloadCsv(
        "inventory-valuation.csv",
        ["Product", "SKU", "Stock", "Unit", "Cost Price", "Selling Price", "Cost Value"],
        data.products.map((p) => [
          p.name,
          p.sku || "",
          p.current_stock,
          p.unit,
          data.canViewProfits ? p.purchase_price_minor / 100 : "Restricted",
          p.selling_price_minor / 100,
          data.canViewProfits
            ? (Number(p.current_stock) * p.purchase_price_minor) / 100
            : "Restricted",
        ]),
      );
    } else if (activeTab === "movements") {
      downloadCsv(
        "stock-movements.csv",
        ["Date", "Product", "Movement", "Quantity", "Note"],
        data.movements.map((m: any) => [
          m.created_at,
          m.products?.name || "",
          m.movement_type,
          m.quantity,
          m.note || "",
        ]),
      );
    } else if (activeTab === "customers") {
      downloadCsv(
        "customer-balances.csv",
        ["Customer", "Phone", "Balance"],
        data.customers.map((c) => [c.name, c.phone || "", c.current_balance_minor / 100]),
      );
    } else if (activeTab === "suppliers") {
      downloadCsv(
        "supplier-balances.csv",
        ["Supplier", "Phone", "Payable"],
        data.suppliers.map((s) => [s.name, s.phone || "", Math.abs(s.current_balance_minor) / 100]),
      );
    } else if (activeTab === "cashflow") {
      downloadCsv(
        "cash-flow.csv",
        ["Date", "Account", "Type", "Note", "Amount"],
        data.cashFlow.map((t: any) => [
          t.occurred_at,
          t.business_accounts?.name || "",
          t.tx_type,
          t.note || "",
          t.amount_minor / 100,
        ]),
      );
    } else {
      downloadCsv(
        "profit-and-loss.csv",
        ["Metric", "Amount"],
        [
          ["Total Sales", data.pnl.totalSalesMinor / 100],
          ["Total Purchases", (data.pnl.totalPurchasesMinor ?? 0) / 100],
          ["Total Expenses", data.pnl.totalExpensesMinor / 100],
          ["Net Profit", (data.pnl.netProfitMinor ?? 0) / 100],
        ],
      );
    }
  };

  const q = search.toLowerCase();

  return (
    <div className="space-y-6">
      <p className="text-xs text-muted-foreground">
        Date filters use Nepal-local civil dates stored as Gregorian dates. Inventory and party
        balances show current balances, not historical snapshots. Fiscal presets only change the
        date filter. The posting lock is not a statutory close.
      </p>
      {/* Date & Export Controls */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          {periodControl.data?.state.closed_through && (
            <span className="rounded-md border bg-muted/40 px-3 py-1.5 text-xs font-medium">
              Posting lock through {periodControl.data.state.closed_through} (UTC)
            </span>
          )}
          {periodControl.isError && (
            <span className="text-xs text-muted-foreground">
              Accounting lock status unavailable
            </span>
          )}
          {(["today", "week", "month", "year", "fiscal", "previous fiscal", "all"] as const).map(
            (p) => (
              <Button
                key={p}
                size="sm"
                variant="outline"
                disabled={(p === "fiscal" || p === "previous fiscal") && !settings}
                onClick={() => applyPreset(p)}
                className="capitalize text-xs h-11 sm:h-8"
              >
                {p}
              </Button>
            ),
          )}
          <Input
            type="date"
            aria-label="Report start date (AD, Nepal time)"
            min="1986-01-01"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              if (to && e.target.value > to) setTo(e.target.value);
            }}
            className="w-[calc(50%-0.25rem)] sm:w-36 h-11 sm:h-8 text-xs bg-card"
          />
          <Input
            type="date"
            aria-label="Report end date (AD, Nepal time)"
            min="1986-01-01"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              if (from && e.target.value && e.target.value < from) setFrom(e.target.value);
            }}
            className="w-[calc(50%-0.25rem)] sm:w-36 h-11 sm:h-8 text-xs bg-card"
          />
        </div>
        <div className="flex gap-2">
          {canExport && activeTab !== "vat" && (
            <Button
              size="sm"
              variant="outline"
              onClick={exportCurrentTab}
              className="h-11 sm:h-8 text-xs flex-1 sm:flex-none"
            >
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => window.print()}
            className="h-11 sm:h-8 text-xs flex-1 sm:flex-none"
          >
            <Printer className="mr-1.5 h-3.5 w-3.5" /> Print / PDF
          </Button>
        </div>
      </div>

      <BsReportFilter
        from={from}
        to={to}
        onChange={(start, end) => {
          setFrom(start);
          setTo(end);
        }}
      />
      <section className="rounded-xl border p-4 space-y-3" aria-label="Document tax summary">
        <h2 className="font-semibold">Document tax summary</h2>
        <p className="text-sm text-muted-foreground">
          Nepal time (AD dates). Configured Gregorian fiscal filters are separate from the BS
          reporting presets. Includes active invoices and bills only; not a statutory VAT return or
          tax-credit calculation.
        </p>
        {tax ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <KpiCard
                label="Recorded sales tax"
                value={formatNepaliNumber(tax.sales.tax, currency)}
              />
              <KpiCard
                label="Recorded purchase tax"
                value={formatNepaliNumber(tax.purchases.tax, currency)}
              />
            </div>
            {canExport && (
              <Button
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "document-tax-summary.csv",
                    [
                      "Period start AD",
                      "Period end AD",
                      "Kind",
                      "Documents",
                      "Amount excluding recorded tax",
                      "Recorded tax",
                      "Currency",
                    ],
                    [
                      [
                        from,
                        to,
                        "Sales",
                        tax!.sales.count,
                        tax!.sales.net / 100,
                        tax!.sales.tax / 100,
                        currency,
                      ],
                      [
                        from,
                        to,
                        "Purchases",
                        tax!.purchases.count,
                        tax!.purchases.net / 100,
                        tax!.purchases.tax / 100,
                        currency,
                      ],
                    ],
                  )
                }
              >
                Export document tax summary
              </Button>
            )}
          </>
        ) : (
          <p role="alert">Tax summary unavailable: invalid monetary data.</p>
        )}
      </section>
      {/* Financial Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Sales"
          value={formatNepaliNumber(data.pnl.totalSalesMinor, currency)}
          icon={<FileSpreadsheet className="h-4 w-4" />}
        />
        <KpiCard
          label="Total Purchases"
          value={
            data.pnl.totalPurchasesMinor !== null
              ? formatNepaliNumber(data.pnl.totalPurchasesMinor, currency)
              : "Restricted"
          }
        />
        <KpiCard
          label="Total Expenses"
          value={formatNepaliNumber(data.pnl.totalExpensesMinor, currency)}
          trendTone="negative"
        />
        <KpiCard
          label="Net Profit"
          value={
            data.pnl.netProfitMinor !== null
              ? formatNepaliNumber(data.pnl.netProfitMinor, currency)
              : "Restricted"
          }
          trendTone={
            data.pnl.netProfitMinor !== null && data.pnl.netProfitMinor >= 0
              ? "positive"
              : "negative"
          }
        />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="w-full sm:w-fit justify-start overflow-x-auto sm:flex-wrap sm:h-auto gap-1 no-print">
          <TabsTrigger value="vat" className="text-xs">
            VAT register
          </TabsTrigger>
          <TabsTrigger value="pnl" className="text-xs">
            Profit & Loss
          </TabsTrigger>
          <TabsTrigger value="sales" className="text-xs">
            Sales
          </TabsTrigger>
          <TabsTrigger value="purchases" className="text-xs">
            Purchases
          </TabsTrigger>
          <TabsTrigger value="expenses" className="text-xs">
            Expenses
          </TabsTrigger>
          <TabsTrigger value="valuation" className="text-xs">
            Inventory Valuation
          </TabsTrigger>
          <TabsTrigger value="movements" className="text-xs">
            Stock Movements
          </TabsTrigger>
          <TabsTrigger value="customers" className="text-xs">
            Customer Balances
          </TabsTrigger>
          <TabsTrigger value="suppliers" className="text-xs">
            Supplier Balances
          </TabsTrigger>
          <TabsTrigger value="cashflow" className="text-xs">
            Cash Flow
          </TabsTrigger>
        </TabsList>

        <TabsContent value="vat" className="mt-4">
          <VatRateReview data={data.vatRates} currency={currency} canExport={canExport} />
          <VatReviewRegister
            key={from + to}
            sales={data.sales}
            purchases={data.purchases}
            parties={[...data.customers, ...data.suppliers]}
            identities={data.vatIdentities}
            rates={data.vatRates}
            currency={currency}
            canExport={canExport}
          />
        </TabsContent>
        <TabsContent value="pnl" className="mt-4 grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5 card-elevated p-4 sm:p-6 space-y-3 text-sm">
            <h2 className="section-title">Profit & Loss Statement</h2>
            <div className="flex justify-between py-2 border-b border-border">
              <span>Total Sales (incl. tax)</span>
              <span className="font-mono font-semibold text-success">
                {formatNepaliNumber(data.pnl.totalSalesMinor, currency)}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-border">
              <span>Sales tax</span>
              <span className="font-mono">
                {formatNepaliNumber(data.pnl.totalSalesTaxMinor, currency)}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-border">
              <span>Cost of Goods Sold</span>
              <span className="font-mono">
                {data.pnl.totalCogsMinor !== null
                  ? formatNepaliNumber(data.pnl.totalCogsMinor, currency)
                  : "Unavailable"}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-border">
              <span>Gross Profit</span>
              <span className="font-mono font-semibold">
                {data.pnl.grossProfitMinor !== null
                  ? formatNepaliNumber(data.pnl.grossProfitMinor, currency)
                  : "Restricted"}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-border">
              <span>Operating Expenses</span>
              <span className="font-mono text-destructive">
                -{formatNepaliNumber(data.pnl.totalExpensesMinor, currency)}
              </span>
            </div>
            <div className="flex justify-between pt-2 text-base font-bold">
              <span>Net Profit / (Loss)</span>
              <span className="font-mono text-primary">
                {data.pnl.netProfitMinor !== null
                  ? formatNepaliNumber(data.pnl.netProfitMinor, currency)
                  : "Restricted"}
              </span>
            </div>
          </div>
          <div className="min-w-0 lg:col-span-7 card-elevated p-4 sm:p-5">
            <h2 className="section-title mb-3">Period Summary Chart</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summaryChartData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--color-border)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 12, fill: "var(--color-muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--color-card)",
                      borderColor: "var(--color-border)",
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="amount" fill="#2563EB" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="sales" className="mt-4">
          <DataTable
            data={data.sales.filter(
              (s: any) =>
                !q ||
                s.invoice_number.toLowerCase().includes(q) ||
                (s.parties?.name ?? "").toLowerCase().includes(q),
            )}
            getRowKey={(s: any) => s.id}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Filter sales..."
            mobileCard={(s: any) => (
              <div className="card-elevated p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-semibold">{s.invoice_number}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      {s.parties?.name || "Walk-in"}
                    </div>
                  </div>
                  <StatusBadge status={s.status} />
                </div>
                <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                  <span className="text-muted-foreground">
                    {new Date(s.issued_at).toLocaleDateString()}
                  </span>
                  <span className="font-mono font-semibold">
                    {formatNepaliNumber(s.total_minor, currency)}
                  </span>
                </div>
              </div>
            )}
            columns={
              [
                {
                  key: "inv",
                  header: "Invoice #",
                  sortValue: (s: any) => s.invoice_number,
                  render: (s: any) => (
                    <span className="font-mono font-semibold">{s.invoice_number}</span>
                  ),
                },
                {
                  key: "cust",
                  header: "Customer",
                  sortValue: (s: any) => s.parties?.name || "",
                  render: (s: any) => s.parties?.name || "Walk-in",
                },
                {
                  key: "date",
                  header: "Date",
                  sortValue: (s: any) => s.issued_at,
                  render: (s: any) => new Date(s.issued_at).toLocaleDateString(),
                },
                {
                  key: "status",
                  header: "Status",
                  sortValue: (s: any) => s.status,
                  render: (s: any) => <StatusBadge status={s.status} />,
                },
                {
                  key: "total",
                  header: "Total",
                  align: "right",
                  sortValue: (s: any) => s.total_minor,
                  render: (s: any) => (
                    <span className="font-mono font-semibold">
                      {formatNepaliNumber(s.total_minor, currency)}
                    </span>
                  ),
                },
              ] as DataColumn<any>[]
            }
          />
        </TabsContent>

        <TabsContent value="purchases" className="mt-4">
          <DataTable
            data={data.purchases.filter(
              (p: any) =>
                !q ||
                p.bill_number.toLowerCase().includes(q) ||
                (p.parties?.name ?? "").toLowerCase().includes(q),
            )}
            getRowKey={(p: any) => p.id}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Filter purchases..."
            mobileCard={(p: any) => (
              <div className="card-elevated p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-semibold">{p.bill_number}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      {p.parties?.name || "Cash"}
                    </div>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                  <span className="text-muted-foreground">
                    {new Date(p.billed_at).toLocaleDateString()}
                  </span>
                  <span className="font-mono font-semibold">
                    {formatNepaliNumber(p.total_minor, currency)}
                  </span>
                </div>
              </div>
            )}
            columns={[
              {
                key: "bill",
                header: "Bill #",
                sortValue: (p: any) => p.bill_number,
                render: (p: any) => (
                  <span className="font-mono font-semibold">{p.bill_number}</span>
                ),
              },
              {
                key: "sup",
                header: "Supplier",
                sortValue: (p: any) => p.parties?.name || "",
                render: (p: any) => p.parties?.name || "Cash",
              },
              {
                key: "date",
                header: "Date",
                sortValue: (p: any) => p.billed_at,
                render: (p: any) => new Date(p.billed_at).toLocaleDateString(),
              },
              {
                key: "status",
                header: "Status",
                sortValue: (p: any) => p.status,
                render: (p: any) => <StatusBadge status={p.status} />,
              },
              {
                key: "total",
                header: "Total",
                align: "right",
                sortValue: (p: any) => p.total_minor,
                render: (p: any) => (
                  <span className="font-mono font-semibold">
                    {formatNepaliNumber(p.total_minor, currency)}
                  </span>
                ),
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="expenses" className="mt-4">
          <DataTable
            data={data.expenses.filter((e: any) => !q || e.title.toLowerCase().includes(q))}
            getRowKey={(e: any) => e.id}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Filter expenses..."
            mobileCard={(e: any) => (
              <div className="card-elevated p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-sm truncate">{e.title}</div>
                    <div className="text-xs text-muted-foreground capitalize">
                      {e.expense_categories?.name || "General"} · {e.payment_method}
                    </div>
                  </div>
                  <span className="font-mono font-semibold text-sm text-destructive shrink-0">
                    {formatNepaliNumber(e.amount_minor, currency)}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {new Date(e.occurred_at).toLocaleDateString()}
                </div>
              </div>
            )}
            columns={[
              {
                key: "date",
                header: "Date",
                sortValue: (e: any) => e.occurred_at,
                render: (e: any) => new Date(e.occurred_at).toLocaleDateString(),
              },
              {
                key: "title",
                header: "Title",
                sortValue: (e: any) => e.title,
                render: (e: any) => <span className="font-medium">{e.title}</span>,
              },
              {
                key: "cat",
                header: "Category",
                sortValue: (e: any) => e.expense_categories?.name || "",
                render: (e: any) => e.expense_categories?.name || "General",
              },
              {
                key: "method",
                header: "Method",
                render: (e: any) => <span className="capitalize">{e.payment_method}</span>,
              },
              {
                key: "amount",
                header: "Amount",
                align: "right",
                sortValue: (e: any) => e.amount_minor,
                render: (e: any) => (
                  <span className="font-mono font-semibold text-destructive">
                    {formatNepaliNumber(e.amount_minor, currency)}
                  </span>
                ),
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="valuation" className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <KpiCard
              label="Cost Value"
              value={
                data.canViewProfits
                  ? formatNepaliNumber(data.valuation.totalCostValueMinor, currency)
                  : "Restricted"
              }
            />
            <KpiCard
              label="Retail Value"
              value={formatNepaliNumber(data.valuation.totalRetailValueMinor, currency)}
              trendTone="positive"
            />
            <KpiCard
              label="Potential Margin"
              value={
                data.canViewProfits
                  ? formatNepaliNumber(data.valuation.potentialGrossMarginMinor, currency)
                  : "Restricted"
              }
            />
          </div>
          <DataTable
            data={data.products.filter((p) => !q || p.name.toLowerCase().includes(q))}
            getRowKey={(p) => p.id}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Filter products..."
            mobileCard={(p) => (
              <div className="card-elevated p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium text-sm">{p.name}</span>
                  <span className="font-mono text-xs font-semibold shrink-0">
                    {p.current_stock} {p.unit}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 border-t border-border pt-2 text-xs">
                  <div>
                    <div className="text-muted-foreground">Cost</div>
                    <div className="font-mono">
                      {data.canViewProfits
                        ? formatNepaliNumber(p.purchase_price_minor, currency)
                        : "Restricted"}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Sell</div>
                    <div className="font-mono">
                      {formatNepaliNumber(p.selling_price_minor, currency)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-muted-foreground">Valuation</div>
                    <div className="font-mono font-semibold">
                      {data.canViewProfits
                        ? formatNepaliNumber(
                            Math.round(Number(p.current_stock) * p.purchase_price_minor),
                            currency,
                          )
                        : "Restricted"}
                    </div>
                  </div>
                </div>
              </div>
            )}
            columns={[
              {
                key: "name",
                header: "Product",
                sortValue: (p) => p.name,
                render: (p) => <span className="font-medium">{p.name}</span>,
              },
              {
                key: "stock",
                header: "Stock",
                align: "right",
                sortValue: (p) => Number(p.current_stock),
                render: (p) => (
                  <span className="font-mono">
                    {p.current_stock} {p.unit}
                  </span>
                ),
              },
              {
                key: "cost",
                header: "Cost Price",
                align: "right",
                sortValue: (p) => p.purchase_price_minor,
                render: (p) => (
                  <span className="font-mono">
                    {data.canViewProfits
                      ? formatNepaliNumber(p.purchase_price_minor, currency)
                      : "Restricted"}
                  </span>
                ),
              },
              {
                key: "sell",
                header: "Selling Price",
                align: "right",
                sortValue: (p) => p.selling_price_minor,
                render: (p) => (
                  <span className="font-mono">
                    {formatNepaliNumber(p.selling_price_minor, currency)}
                  </span>
                ),
              },
              {
                key: "val",
                header: "Cost Valuation",
                align: "right",
                sortValue: (p) => Number(p.current_stock) * p.purchase_price_minor,
                render: (p) => (
                  <span className="font-mono font-semibold">
                    {data.canViewProfits
                      ? formatNepaliNumber(
                          Math.round(Number(p.current_stock) * p.purchase_price_minor),
                          currency,
                        )
                      : "Restricted"}
                  </span>
                ),
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="movements" className="mt-4">
          <DataTable
            data={data.movements}
            getRowKey={(m: any) => m.id}
            mobileCard={(m: any) => (
              <div className="card-elevated p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-sm truncate">{m.products?.name || "N/A"}</div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(m.created_at).toLocaleString()}
                    </div>
                  </div>
                  <StatusBadge
                    status={m.movement_type.includes("in") ? "in_stock" : "returned"}
                    label={m.movement_type}
                  />
                </div>
                <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                  <span className="text-muted-foreground truncate">{m.note || "No note"}</span>
                  <span className="font-mono font-semibold shrink-0">
                    {m.quantity} {m.products?.unit || ""}
                  </span>
                </div>
              </div>
            )}
            columns={[
              {
                key: "date",
                header: "Date",
                sortValue: (m: any) => m.created_at,
                render: (m: any) => new Date(m.created_at).toLocaleString(),
              },
              {
                key: "prod",
                header: "Product",
                sortValue: (m: any) => m.products?.name || "",
                render: (m: any) => m.products?.name || "—",
              },
              {
                key: "type",
                header: "Movement",
                sortValue: (m: any) => m.movement_type,
                render: (m: any) => (
                  <StatusBadge
                    status={m.movement_type.includes("in") ? "in_stock" : "returned"}
                    label={m.movement_type}
                  />
                ),
              },
              {
                key: "qty",
                header: "Qty",
                align: "right",
                sortValue: (m: any) => Number(m.quantity),
                render: (m: any) => (
                  <span className="font-mono">
                    {m.quantity} {m.products?.unit || ""}
                  </span>
                ),
              },
              { key: "note", header: "Note", render: (m: any) => m.note || "—" },
            ]}
          />
        </TabsContent>

        <TabsContent value="customers" className="mt-4">
          <DataTable
            data={data.customers.filter((c) => !q || c.name.toLowerCase().includes(q))}
            getRowKey={(c) => c.id}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Filter customers..."
            mobileCard={(c) => (
              <div className="card-elevated p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">{c.name}</div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {c.phone || "No phone"}
                  </div>
                </div>
                <span className="font-mono font-semibold text-sm shrink-0">
                  {formatNepaliNumber(c.current_balance_minor, currency)}
                </span>
              </div>
            )}
            columns={[
              {
                key: "name",
                header: "Customer",
                sortValue: (c) => c.name,
                render: (c) => <span className="font-medium">{c.name}</span>,
              },
              {
                key: "phone",
                header: "Phone",
                render: (c) => <span className="font-mono text-xs">{c.phone || "—"}</span>,
              },
              {
                key: "bal",
                header: "Balance",
                align: "right",
                sortValue: (c) => c.current_balance_minor,
                render: (c) => (
                  <span className="font-mono font-semibold">
                    {formatNepaliNumber(c.current_balance_minor, currency)}
                  </span>
                ),
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="suppliers" className="mt-4">
          <DataTable
            data={data.suppliers.filter((s) => !q || s.name.toLowerCase().includes(q))}
            getRowKey={(s) => s.id}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Filter suppliers..."
            mobileCard={(s) => (
              <div className="card-elevated p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">{s.name}</div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {s.phone || "No phone"}
                  </div>
                </div>
                <span className="font-mono font-semibold text-sm shrink-0">
                  {formatNepaliNumber(Math.abs(s.current_balance_minor), currency)}
                </span>
              </div>
            )}
            columns={[
              {
                key: "name",
                header: "Supplier",
                sortValue: (s) => s.name,
                render: (s) => <span className="font-medium">{s.name}</span>,
              },
              {
                key: "phone",
                header: "Phone",
                render: (s) => <span className="font-mono text-xs">{s.phone || "—"}</span>,
              },
              {
                key: "bal",
                header: "Payable",
                align: "right",
                sortValue: (s) => Math.abs(s.current_balance_minor),
                render: (s) => (
                  <span className="font-mono font-semibold">
                    {formatNepaliNumber(Math.abs(s.current_balance_minor), currency)}
                  </span>
                ),
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="cashflow" className="mt-4">
          <DataTable
            data={data.cashFlow}
            getRowKey={(t: any) => t.id}
            mobileCard={(t: any) => (
              <div className="card-elevated p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-sm truncate">
                      {t.business_accounts?.name || "Account"}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(t.occurred_at).toLocaleDateString()}
                    </div>
                  </div>
                  <StatusBadge
                    status={t.tx_type.includes("in") ? "paid" : "unpaid"}
                    label={t.tx_type}
                  />
                </div>
                <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                  <span className="text-muted-foreground truncate">{t.note || "No note"}</span>
                  <span className="font-mono font-semibold shrink-0">
                    {formatNepaliNumber(t.amount_minor, currency)}
                  </span>
                </div>
              </div>
            )}
            columns={[
              {
                key: "date",
                header: "Date",
                sortValue: (t: any) => t.occurred_at,
                render: (t: any) => new Date(t.occurred_at).toLocaleDateString(),
              },
              {
                key: "acc",
                header: "Account",
                sortValue: (t: any) => t.business_accounts?.name || "",
                render: (t: any) => t.business_accounts?.name || "—",
              },
              {
                key: "type",
                header: "Type",
                sortValue: (t: any) => t.tx_type,
                render: (t: any) => (
                  <StatusBadge
                    status={t.tx_type.includes("in") ? "paid" : "unpaid"}
                    label={t.tx_type}
                  />
                ),
              },
              { key: "note", header: "Note", render: (t: any) => t.note || "—" },
              {
                key: "amt",
                header: "Amount",
                align: "right",
                sortValue: (t: any) => t.amount_minor,
                render: (t: any) => (
                  <span className="font-mono font-semibold">
                    {formatNepaliNumber(t.amount_minor, currency)}
                  </span>
                ),
              },
            ]}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
