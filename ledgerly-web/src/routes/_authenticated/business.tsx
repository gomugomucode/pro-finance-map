import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getBusinessDashboard } from "@/lib/finance.functions";
import { formatNepaliNumber } from "@/lib/business-accounting";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  Landmark,
  Package,
  Receipt,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export const Route = createFileRoute("/_authenticated/business")({
  component: BusinessDashboardRoute,
});

function BusinessDashboardRoute() {
  return (
    <BusinessPageShell
      title="Business Dashboard"
      subtitle="Live performance across sales, purchases, expenses, stock, and cash accounts."
      requiredPermission="dashboard:view"
      actions={
        <div className="flex gap-2">
          <Link to="/sales">
            <Button size="sm">+ New Sale</Button>
          </Link>
          <Link to="/expenses">
            <Button size="sm" variant="outline">+ Expense</Button>
          </Link>
        </div>
      }
    >
      {({ businessId, currency }) => (
        <BusinessDashboardContent businessId={businessId} currency={currency} />
      )}
    </BusinessPageShell>
  );
}

function BusinessDashboardContent({ businessId, currency }: { businessId: string; currency: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["business_dashboard", businessId],
    queryFn: () => getBusinessDashboard({ data: { business_id: businessId } }),
  });

  if (isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-2xl bg-muted animate-pulse" />
        ))}
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
        {error instanceof Error ? error.message : "Failed to load dashboard."}
      </div>
    );
  }

  const { kpis, inventorySummary, lowStockProducts, recentSales, recentExpenses, monthlyChart, unreadNotifications } =
    data;

  return (
    <div className="space-y-6">
      {/* Primary Financial KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Sales"
          value={formatNepaliNumber(kpis.totalSalesMinor, currency)}
          icon={<Receipt className="h-5 w-5 text-primary" />}
        />
        <KpiCard
          label="Total Purchases"
          value={
            kpis.totalPurchasesMinor !== null
              ? formatNepaliNumber(kpis.totalPurchasesMinor, currency)
              : "Restricted"
          }
          icon={<ShoppingBag className="h-5 w-5 text-info" />}
        />
        <KpiCard
          label="Total Expenses"
          value={formatNepaliNumber(kpis.totalExpensesMinor, currency)}
          icon={<Wallet className="h-5 w-5 text-destructive" />}
        />
        <KpiCard
          label="Net Profit"
          value={
            kpis.netProfitMinor !== null
              ? formatNepaliNumber(kpis.netProfitMinor, currency)
              : "Restricted"
          }
          icon={<TrendingUp className="h-5 w-5 text-primary" />}
          highlight={kpis.netProfitMinor !== null && kpis.netProfitMinor >= 0}
        />
      </div>

      {/* Balances & Receivables/Payables */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="To Collect (Receivable)"
          value={formatNepaliNumber(kpis.receivableMinor, currency)}
          icon={<ArrowDownRight className="h-5 w-5 text-primary" />}
        />
        <KpiCard
          label="To Pay (Payable)"
          value={formatNepaliNumber(kpis.payableMinor, currency)}
          icon={<ArrowUpRight className="h-5 w-5 text-destructive" />}
        />
        <KpiCard
          label="Cash Balance"
          value={formatNepaliNumber(kpis.cashBalanceMinor, currency)}
          icon={<Wallet className="h-5 w-5 text-primary" />}
        />
        <KpiCard
          label="Bank & Wallet Balance"
          value={formatNepaliNumber(kpis.bankBalanceMinor, currency)}
          icon={<Landmark className="h-5 w-5 text-info" />}
        />
      </div>

      {/* Chart + Inventory Overview */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 card-elevated p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold">Monthly Sales vs Expenses</h2>
              <p className="text-xs text-muted-foreground">Computed from persisted business records</p>
            </div>
            <Link to="/reports" className="text-xs font-semibold text-primary hover:underline">
              View All Reports →
            </Link>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="sales" name="Sales" fill="#3ab98d" radius={[4, 4, 0, 0]} />
                <Bar dataKey="purchases" name="Purchases" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 card-elevated p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Package className="h-4 w-4 text-primary" /> Inventory Health
            </h2>
            <Link to="/inventory" className="text-xs font-semibold text-primary hover:underline">
              Manage
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="text-muted-foreground">Total Products</div>
              <div className="mt-1 text-lg font-bold tabular">{inventorySummary.totalProducts}</div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="text-muted-foreground">Stock Value</div>
              <div className="mt-1 text-sm font-bold tabular">
                {formatNepaliNumber(inventorySummary.totalCostValueMinor, currency, 0)}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-warning" /> Low Stock Alerts (
              {lowStockProducts.length})
            </p>
            {lowStockProducts.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">All stocked items are above threshold.</p>
            ) : (
              lowStockProducts.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs"
                >
                  <span className="font-medium truncate">{p.name}</span>
                  <Badge variant="outline" className="text-warning border-warning/40">
                    {p.current_stock} {p.unit}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Transactions & Alerts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-elevated p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold">Recent Sales Invoices</h2>
            <Link to="/sales" className="text-xs font-semibold text-primary hover:underline">
              All Sales
            </Link>
          </div>
          {recentSales.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">No sales recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {recentSales.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-border px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-semibold">
                      {s.invoice_number} · {s.parties?.name || "Walk-in Customer"}
                    </div>
                    <div className="text-muted-foreground">
                      {new Date(s.issued_at).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold tabular">
                      {formatNepaliNumber(s.total_minor, currency)}
                    </div>
                    <Badge variant="outline" className="mt-0.5 text-[10px] capitalize">
                      {s.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card-elevated p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Bell className="h-4 w-4 text-primary" /> Alerts & Recent Expenses
            </h2>
            <Link to="/expenses" className="text-xs font-semibold text-primary hover:underline">
              All Expenses
            </Link>
          </div>
          {unreadNotifications.length > 0 && (
            <div className="mb-3 space-y-1.5">
              {unreadNotifications.slice(0, 3).map((n: { id: string; title: string; body: string }) => (
                <div key={n.id} className="rounded-lg bg-warning/10 border border-warning/30 px-3 py-2 text-xs">
                  <span className="font-semibold">{n.title}:</span> {n.body}
                </div>
              ))}
            </div>
          )}
          {recentExpenses.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">No expenses recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {recentExpenses.map((e) => (
                <div
                  key={e.id}
                  className="flex items-center justify-between rounded-xl border border-border px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-semibold">{e.title}</div>
                    <div className="text-muted-foreground">
                      {e.expense_categories?.name || "General"} ·{" "}
                      {new Date(e.occurred_at).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="font-bold tabular text-destructive">
                    -{formatNepaliNumber(e.amount_minor, currency)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon,
  highlight,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  highlight?: boolean;
}) {
  return (
    <div className="card-elevated p-4 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground font-medium truncate">{label}</p>
        <p className={`mt-1 text-lg font-bold tabular truncate ${highlight ? "text-primary" : ""}`}>
          {value}
        </p>
      </div>
      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface border border-border">
        {icon}
      </div>
    </div>
  );
}
