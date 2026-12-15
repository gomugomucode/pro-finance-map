import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getBusinessReports } from "@/lib/finance.functions";
import { formatNepaliNumber } from "@/lib/business-accounting";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Download, Printer } from "lucide-react";

export const Route = createFileRoute("/_authenticated/reports")({
  component: ReportsRoute,
});

function ReportsRoute() {
  return (
    <BusinessPageShell
      title="Reports & Analytics"
      subtitle="Sales, purchases, expenses, P&L, inventory valuation, stock movements, party balances, and cash flow."
      requiredPermission="reports:view"
    >
      {({ businessId, currency, can }) => (
        <ReportsContent
          businessId={businessId}
          currency={currency}
          canExport={can("reports:export")}
        />
      )}
    </BusinessPageShell>
  );
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (v: string | number) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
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
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("pnl");

  const applyPreset = (preset: "today" | "week" | "month" | "year" | "all") => {
    const now = new Date();
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    if (preset === "all") {
      setFrom("");
      setTo("");
    } else if (preset === "today") {
      setFrom(iso(now));
      setTo(iso(now));
    } else if (preset === "week") {
      const start = new Date(now);
      start.setDate(now.getDate() - 7);
      setFrom(iso(start));
      setTo(iso(now));
    } else if (preset === "month") {
      setFrom(iso(new Date(now.getFullYear(), now.getMonth(), 1)));
      setTo(iso(now));
    } else if (preset === "year") {
      setFrom(iso(new Date(now.getFullYear(), 0, 1)));
      setTo(iso(now));
    }
  };

  const { data, isLoading } = useQuery({
    queryKey: ["business_reports", businessId, from, to],
    queryFn: () =>
      getBusinessReports({
        data: {
          business_id: businessId,
          from: from ? `${from}T00:00:00.000Z` : undefined,
          to: to ? `${to}T23:59:59.999Z` : undefined,
        },
      }),
  });

  if (isLoading || !data) {
    return <div className="h-64 rounded-2xl bg-muted animate-pulse" />;
  }

  const exportCurrentTab = () => {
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
          p.purchase_price_minor / 100,
          p.selling_price_minor / 100,
          (Number(p.current_stock) * p.purchase_price_minor) / 100,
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

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          {(["today", "week", "month", "year", "all"] as const).map((p) => (
            <Button key={p} size="sm" variant="outline" onClick={() => applyPreset(p)} className="capitalize text-xs h-8">
              {p}
            </Button>
          ))}
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-36 h-8 text-xs" />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-36 h-8 text-xs" />
          <Input placeholder="Search..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-40 h-8 text-xs" />
        </div>
        <div className="flex gap-2">
          {canExport && (
            <Button size="sm" variant="outline" onClick={exportCurrentTab}>
              <Download className="mr-1.5 h-4 w-4" /> Export CSV
            </Button>
          )}
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" /> Print / PDF
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex-wrap h-auto gap-1 no-print">
          <TabsTrigger value="pnl">Profit & Loss</TabsTrigger>
          <TabsTrigger value="sales">Sales</TabsTrigger>
          <TabsTrigger value="purchases">Purchases</TabsTrigger>
          <TabsTrigger value="expenses">Expenses</TabsTrigger>
          <TabsTrigger value="valuation">Inventory Valuation</TabsTrigger>
          <TabsTrigger value="movements">Stock Movements</TabsTrigger>
          <TabsTrigger value="customers">Customer Balances</TabsTrigger>
          <TabsTrigger value="suppliers">Supplier Balances</TabsTrigger>
          <TabsTrigger value="cashflow">Cash Flow</TabsTrigger>
        </TabsList>

        <TabsContent value="pnl" className="mt-4">
          <div className="card-elevated p-6 max-w-xl space-y-3 text-sm">
            <h2 className="text-base font-bold">Profit & Loss Statement</h2>
            <div className="flex justify-between py-2 border-b border-border">
              <span>Total Sales Revenue</span>
              <span className="font-mono font-semibold text-primary">
                {formatNepaliNumber(data.pnl.totalSalesMinor, currency)}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-border">
              <span>Purchases / Cost of Goods</span>
              <span className="font-mono">
                {data.pnl.totalPurchasesMinor !== null
                  ? formatNepaliNumber(data.pnl.totalPurchasesMinor, currency)
                  : "Restricted"}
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
        </TabsContent>

        <TabsContent value="sales" className="mt-4">
          <ReportTable
            headers={["Invoice #", "Customer", "Date", "Status", "Total"]}
            rows={data.sales
              .filter((s: any) => !search || s.invoice_number.toLowerCase().includes(search.toLowerCase()))
              .map((s: any) => [
                s.invoice_number,
                s.parties?.name || "Walk-in",
                new Date(s.issued_at).toLocaleDateString(),
                s.status,
                formatNepaliNumber(s.total_minor, currency),
              ])}
          />
        </TabsContent>

        <TabsContent value="purchases" className="mt-4">
          <ReportTable
            headers={["Bill #", "Supplier", "Date", "Status", "Total"]}
            rows={data.purchases.map((p: any) => [
              p.bill_number,
              p.parties?.name || "Cash",
              new Date(p.billed_at).toLocaleDateString(),
              p.status,
              formatNepaliNumber(p.total_minor, currency),
            ])}
          />
        </TabsContent>

        <TabsContent value="expenses" className="mt-4">
          <ReportTable
            headers={["Date", "Title", "Category", "Method", "Amount"]}
            rows={data.expenses.map((e: any) => [
              new Date(e.occurred_at).toLocaleDateString(),
              e.title,
              e.expense_categories?.name || "General",
              e.payment_method,
              formatNepaliNumber(e.amount_minor, currency),
            ])}
          />
        </TabsContent>

        <TabsContent value="valuation" className="mt-4 space-y-3">
          <div className="card-elevated p-4 flex flex-wrap gap-6 text-sm">
            <div>Total Cost Value: <strong className="font-mono">{formatNepaliNumber(data.valuation.totalCostValueMinor, currency)}</strong></div>
            <div>Total Retail Value: <strong className="font-mono text-primary">{formatNepaliNumber(data.valuation.totalRetailValueMinor, currency)}</strong></div>
            <div>Potential Margin: <strong className="font-mono">{formatNepaliNumber(data.valuation.potentialGrossMarginMinor, currency)}</strong></div>
          </div>
          <ReportTable
            headers={["Product", "Stock", "Cost Price", "Selling Price", "Cost Valuation"]}
            rows={data.products.map((p) => [
              p.name,
              `${p.current_stock} ${p.unit}`,
              formatNepaliNumber(p.purchase_price_minor, currency),
              formatNepaliNumber(p.selling_price_minor, currency),
              formatNepaliNumber(Math.round(Number(p.current_stock) * p.purchase_price_minor), currency),
            ])}
          />
        </TabsContent>

        <TabsContent value="movements" className="mt-4">
          <ReportTable
            headers={["Date", "Product", "Movement", "Quantity", "Note"]}
            rows={data.movements.map((m: any) => [
              new Date(m.created_at).toLocaleString(),
              m.products?.name || "—",
              m.movement_type,
              `${m.quantity} ${m.products?.unit || ""}`,
              m.note || "—",
            ])}
          />
        </TabsContent>

        <TabsContent value="customers" className="mt-4">
          <ReportTable
            headers={["Customer", "Phone", "Balance"]}
            rows={data.customers.map((c) => [
              c.name,
              c.phone || "—",
              formatNepaliNumber(c.current_balance_minor, currency),
            ])}
          />
        </TabsContent>

        <TabsContent value="suppliers" className="mt-4">
          <ReportTable
            headers={["Supplier", "Phone", "Balance"]}
            rows={data.suppliers.map((s) => [
              s.name,
              s.phone || "—",
              formatNepaliNumber(Math.abs(s.current_balance_minor), currency),
            ])}
          />
        </TabsContent>

        <TabsContent value="cashflow" className="mt-4">
          <ReportTable
            headers={["Date", "Account", "Type", "Note", "Amount"]}
            rows={data.cashFlow.map((t: any) => [
              new Date(t.occurred_at).toLocaleDateString(),
              t.business_accounts?.name || "—",
              t.tx_type,
              t.note || "—",
              formatNepaliNumber(t.amount_minor, currency),
            ])}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ReportTable({ headers, rows }: { headers: string[]; rows: (string | number)[][] }) {
  return (
    <div className="card-elevated overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            {headers.map((h) => (
              <th key={h} className="p-3.5">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={headers.length} className="p-8 text-center text-xs text-muted-foreground">
                No records found for this report.
              </td>
            </tr>
          ) : (
            rows.map((r, i) => (
              <tr key={i} className="border-b border-border/50">
                {r.map((cell, j) => (
                  <td key={j} className="p-3.5 text-xs">{cell}</td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
