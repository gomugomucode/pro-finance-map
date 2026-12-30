import { downloadCsvFile } from "@/lib/csv-export";
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  getBusinessDashboard,
  getBusinessReports,
  listBusinessAccounts,
  listBusinessStaff,
  listParties,
  listSales,
} from "@/lib/finance.functions";
import { dashboardTotals, isPostedInvoice, pendingBusinessSetup } from "@/lib/business-dashboard";
import { formatNepaliNumber } from "@/lib/business-accounting";
import { useBusiness } from "@/hooks/useBusiness";
import { BusinessQuickActions } from "@/components/BusinessQuickActions";
import { KpiCard, PageHeader, EmptyState, StatusBadge } from "@/components/ds";
import { BusinessOnboardingModal } from "@/components/BusinessOnboardingModal";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  ArrowDownRight,
  Download,
  Landmark,
  Package,
  Plus,
  Receipt,
  ShoppingBag,
  Store,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export const Route = createFileRoute("/_authenticated/business")({
  component: BusinessDashboardRoute,
});

type DatePreset = "30d" | "90d" | "6m" | "12m" | "all";

function getRangeBounds(preset: DatePreset): { from?: string; to?: string } {
  if (preset === "all") return {};
  const now = new Date();
  const days = preset === "30d" ? 30 : preset === "90d" ? 90 : preset === "6m" ? 180 : 365;
  const from = new Date(now.getTime() - days * 86_400_000);
  return { from: from.toISOString(), to: now.toISOString() };
}

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

const PIE_COLORS = ["#2563EB", "#16A34A", "#D97706", "#64748B", "#DC2626"];

function BusinessDashboardRoute() {
  const { activeBusinessId, business, currency, can, isLoading, switchBusiness, error, retry } =
    useBusiness();
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [preset, setPreset] = useState<DatePreset>("6m");

  if (error)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState
          title="Could not load business"
          description="Check your connection and try again."
          action={<Button onClick={retry}>Try again</Button>}
        />
      </div>
    );

  if (isLoading) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <KpiCard key={i} label="" value="" loading />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!activeBusinessId || !business) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState
          icon={<Store className="h-6 w-6 text-primary" />}
          title="Welcome to KhataFlow"
          description="Create your first business workspace to view live sales, inventory, cash accounts, and financial analytics."
          action={
            <Button onClick={() => setOnboardingOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Create Business
            </Button>
          }
        />
        <BusinessOnboardingModal
          open={onboardingOpen}
          onOpenChange={setOnboardingOpen}
          onCreated={switchBusiness}
        />
      </div>
    );
  }

  if (!can("dashboard:view"))
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState
          title="Access restricted"
          description="Your role does not have dashboard access. Use the modules available in the navigation."
        />
      </div>
    );

  return (
    <DashboardContent
      key={activeBusinessId}
      businessId={activeBusinessId}
      businessName={business.name}
      currency={currency}
      canManageStaff={can("staff:manage")}
      canViewReports={can("reports:view")}
      canViewSales={can("sales:read")}
      canViewParties={can("parties:read")}
      canViewAccounts={can("accounts:read")}
      canExportReports={can("reports:export") && can("reports:view")}
      preset={preset}
      setPreset={setPreset}
    />
  );
}

function DashboardContent({
  businessId,
  businessName,
  currency,
  canManageStaff,
  canViewReports,
  canViewSales,
  canViewParties,
  canViewAccounts,
  canExportReports,
  preset,
  setPreset,
}: {
  businessId: string;
  businessName: string;
  currency: string;
  canManageStaff: boolean;
  canViewReports: boolean;
  canViewSales: boolean;
  canViewParties: boolean;
  canViewAccounts: boolean;
  canExportReports: boolean;
  preset: DatePreset;
  setPreset: (p: DatePreset) => void;
}) {
  const { can } = useBusiness();
  const bounds = useMemo(() => getRangeBounds(preset), [preset]);

  const dashQuery = useQuery({
    queryKey: ["business_dashboard", businessId],
    queryFn: () => getBusinessDashboard({ data: { business_id: businessId } }),
  });

  const reportsQuery = useQuery({
    queryKey: ["business_reports", businessId, bounds.from ?? "", bounds.to ?? ""],
    queryFn: () =>
      getBusinessReports({
        data: { business_id: businessId, from: bounds.from, to: bounds.to },
      }),
    enabled: canViewReports,
  });

  const salesQuery = useQuery({
    queryKey: ["business_sales", businessId],
    queryFn: () => listSales({ data: { business_id: businessId } }),
    enabled: canViewSales,
  });

  const accountsQuery = useQuery({
    queryKey: ["business_accounts", businessId],
    queryFn: () => listBusinessAccounts({ data: { business_id: businessId } }),
    enabled: canViewAccounts,
  });

  const partiesQuery = useQuery({
    queryKey: ["business_parties", businessId],
    queryFn: () => listParties({ data: { business_id: businessId } }),
    enabled: canViewParties,
  });

  const staffQuery = useQuery({
    queryKey: ["business_staff", businessId],
    queryFn: () => listBusinessStaff({ data: { business_id: businessId } }),
    enabled: canManageStaff,
  });

  const dash = dashQuery.data;
  const rep = reportsQuery.data;

  // Derived period series and breakdowns from real DB records
  const chartSeries = useMemo(() => {
    if (!dash) return [];
    return dash.monthlyChart;
  }, [dash]);

  const expenseBreakdown = useMemo(() => {
    const list = canViewReports
      ? reportsQuery.isSuccess
        ? (rep?.expenses ?? [])
        : []
      : (dash?.recentExpenses ?? []);
    const map = new Map<string, number>();
    for (const e of list) {
      const cat = e.expense_categories?.name || "General";
      map.set(cat, (map.get(cat) ?? 0) + e.amount_minor / 100);
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);
  }, [canViewReports, reportsQuery.isSuccess, rep?.expenses, dash?.recentExpenses]);

  const topSellingProducts = useMemo(() => {
    const sales = salesQuery.data ?? [];
    const agg = new Map<string, { name: string; qty: number; revenueMinor: number }>();
    for (const s of sales) {
      if (!isPostedInvoice(s)) continue;
      for (const it of s.sales_items ?? []) {
        const key = it.product_id || it.item_name;
        const prev = agg.get(key) ?? { name: it.item_name, qty: 0, revenueMinor: 0 };
        prev.qty += Number(it.quantity);
        prev.revenueMinor += Number(it.line_total_minor);
        agg.set(key, prev);
      }
    }
    return Array.from(agg.entries())
      .map(([key, value]) => ({ key, ...value }))
      .sort((a, b) => b.revenueMinor - a.revenueMinor)
      .slice(0, 5);
  }, [salesQuery.data]);

  const recentTransactions = useMemo(() => {
    if (!dash) return [];
    const items = [
      ...dash.recentSales.map((s) => ({
        id: `sale-${s.id}`,
        title: `${s.invoice_number} · ${s.parties?.name || "Walk-in"}`,
        kind: "Sale" as const,
        date: s.issued_at,
        amountMinor: s.total_minor,
        status: s.status,
      })),
      ...dash.recentExpenses.map((e) => ({
        id: `exp-${e.id}`,
        title: e.title,
        kind: "Expense" as const,
        date: e.occurred_at,
        amountMinor: -e.amount_minor,
        status: e.expense_categories?.name || "General",
      })),
    ];
    return items
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 6);
  }, [dash]);

  const outstandingParties = useMemo(() => {
    return (partiesQuery.data ?? [])
      .filter((p) => p.current_balance_minor !== 0)
      .sort((a, b) => Math.abs(b.current_balance_minor) - Math.abs(a.current_balance_minor))
      .slice(0, 5);
  }, [partiesQuery.data]);

  const totals = dash
    ? dashboardTotals(canViewReports, reportsQuery.isSuccess ? rep?.pnl : undefined, dash.kpis)
    : undefined;
  const exportSummaryCsv = () => {
    if (!dash || !totals || !canExportReports) return;
    const major = (minor: number | null) => (minor === null ? "Unavailable" : minor / 100);
    const rows = [
      ["Business", businessName],
      ["Range", canViewReports ? preset : "All time"],
      ["Total Sales", canViewSales ? major(totals.totalSalesMinor) : "Restricted"],
      [
        "Total Purchases",
        can("profits:view") && can("purchases:read")
          ? major(totals.totalPurchasesMinor)
          : "Restricted",
      ],
      ["Total Expenses", can("expenses:read") ? major(totals.totalExpensesMinor) : "Restricted"],
      ["Net Profit", major(totals.netProfitMinor)],
      [
        "Current outstanding receivables",
        canViewParties ? major(dash.kpis.receivableMinor) : "Restricted",
      ],
    ];
    downloadCsvFile(`khataflow-dashboard-${preset}.csv`, rows);
  };

  if (dashQuery.isError)
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState
          title="Dashboard could not load"
          description="Check your connection and try again."
          action={<Button onClick={() => void dashQuery.refetch()}>Try again</Button>}
        />
      </div>
    );

  if (dashQuery.isLoading || !dash) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <KpiCard key={i} label="" value="" loading />
          ))}
        </div>
      </div>
    );
  }

  const scope = canViewReports ? "Selected period" : "All recorded dates";
  const reportStatus = !totals ? (reportsQuery.isError ? "Unavailable" : "Loading…") : null;
  const monetaryValue = (amount: number | null | undefined, authorized = true) =>
    !authorized
      ? "Restricted"
      : (reportStatus ?? (amount == null ? "Unavailable" : formatNepaliNumber(amount, currency)));
  const setup = pendingBusinessSetup({
    productCount: can("inventory:read") ? dash.inventorySummary.totalProducts : undefined,
    partyCount: partiesQuery.isSuccess ? partiesQuery.data.length : undefined,
    hasPostedInvoice: canViewSales ? dash.hasPostedInvoice : undefined,
    canAddProduct: can("inventory:read") && can("inventory:write"),
    canAddParty: canViewParties && can("parties:write"),
    canAddSale: canViewSales && can("sales:write"),
  });
  const setupActions = {
    product: {
      to: "/inventory",
      title: "Add your products",
      detail: "Set prices, units and opening stock.",
    },
    party: {
      to: "/parties",
      title: "Add a customer or supplier",
      detail: "Track credit and payments in the party ledger.",
    },
    sale: {
      to: "/sales",
      title: "Create your first invoice",
      detail: "Record a cash or credit sale.",
    },
  } as const;

  const todayFormatted = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <PageHeader
        title={`${getGreeting()}, ${businessName}`}
        subtitle={todayFormatted}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canViewReports && (
              <Select value={preset} onValueChange={(v: DatePreset) => setPreset(v)}>
                <SelectTrigger
                  aria-label="Financial reporting period"
                  className="h-11 sm:h-9 w-40 text-xs font-medium bg-card"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="30d">Last 30 days</SelectItem>
                  <SelectItem value="90d">Last 90 days</SelectItem>
                  <SelectItem value="6m">Last 6 months</SelectItem>
                  <SelectItem value="12m">Last 12 months</SelectItem>
                  <SelectItem value="all">All time</SelectItem>
                </SelectContent>
              </Select>
            )}
            {canExportReports && (
              <Button
                variant="outline"
                size="sm"
                onClick={exportSummaryCsv}
                disabled={!totals || reportsQuery.isFetching}
                className="h-9 text-xs"
              >
                <Download className="mr-1.5 h-3.5 w-3.5" /> Export
              </Button>
            )}
          </div>
        }
      />

      {setup.length > 0 && (
        <section
          aria-labelledby="business-setup-title"
          className="rounded-2xl border border-primary/20 bg-card p-4 sm:p-6 space-y-4"
        >
          <div>
            <h2 id="business-setup-title" className="text-lg font-semibold">
              Get your business ready
            </h2>
            <p className="text-sm text-muted-foreground">
              Start with these steps, or record a sale right away.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {setup.map((step) => {
              const action = setupActions[step];
              return (
                <Link
                  key={step}
                  to={action.to}
                  search={{ create: true }}
                  className="min-w-0 rounded-xl border border-border p-4 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {action.title}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">{action.detail}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}
      <BusinessQuickActions />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">
          Financial overview{" "}
          <span className="ml-1 text-xs font-normal text-muted-foreground">· {scope}</span>
        </h2>
        {canViewReports && reportsQuery.isError && (
          <Button variant="outline" size="sm" onClick={() => void reportsQuery.refetch()}>
            Retry report
          </Button>
        )}
      </div>
      {canViewReports && reportsQuery.isError && (
        <p role="alert" className="text-sm text-destructive">
          Could not load the selected period. Current balances remain visible; period totals and
          export are unavailable.
        </p>
      )}

      <div className="grid gap-3 grid-cols-1 min-[380px]:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Sales"
          value={monetaryValue(totals?.totalSalesMinor, canViewSales)}
          icon={<Receipt className="h-4 w-4 text-primary" />}
          comparison={scope}
        />
        <KpiCard
          label="Total Purchases"
          value={monetaryValue(
            totals?.totalPurchasesMinor,
            can("profits:view") && can("purchases:read"),
          )}
          icon={<ShoppingBag className="h-4 w-4 text-info" />}
          comparison={scope}
        />
        <KpiCard
          label="Total Expenses"
          value={monetaryValue(totals?.totalExpensesMinor, can("expenses:read"))}
          icon={<Wallet className="h-4 w-4 text-destructive" />}
          comparison={scope}
        />
        <KpiCard
          label="Net Profit"
          value={monetaryValue(totals?.netProfitMinor, can("profits:view"))}
          icon={<TrendingUp className="h-4 w-4 text-success" />}
          comparison={scope}
        />
      </div>
      <section aria-labelledby="current-balances-heading" className="space-y-3">
        <h2 id="current-balances-heading" className="text-base font-semibold">
          Current balances
        </h2>
        <div className="grid gap-3 grid-cols-1 min-[380px]:grid-cols-2">
          <KpiCard
            label="Cash & Bank"
            value={
              canViewAccounts
                ? formatNepaliNumber(
                    dash.kpis.cashBalanceMinor + dash.kpis.bankBalanceMinor,
                    currency,
                  )
                : "Restricted"
            }
            icon={<Landmark className="h-4 w-4 text-primary" />}
            comparison={canViewAccounts ? "Current balance" : "Role restricted"}
          />
          <KpiCard
            label="Receivables"
            value={
              canViewParties
                ? formatNepaliNumber(dash.kpis.receivableMinor, currency)
                : "Restricted"
            }
            icon={<ArrowDownRight className="h-4 w-4 text-warning" />}
            comparison={
              canViewParties
                ? `Current payable: ${formatNepaliNumber(dash.kpis.payableMinor, currency)}`
                : "Role restricted"
            }
          />
        </div>
      </section>

      {/* Rolling trends are separate from the report-period summary. */}
      <h2 className="text-base font-semibold">Trends and expenses</h2>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 card-elevated p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="section-title">Income vs Expenses</h2>
              <p className="text-xs text-muted-foreground">
                Last six calendar months · invoices and expenses
              </p>
            </div>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartSeries}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--color-border)"
                  vertical={false}
                />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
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
                {canViewSales && (
                  <Bar dataKey="sales" name="Invoice sales" fill="#2563EB" radius={[4, 4, 0, 0]} />
                )}
                {can("expenses:read") && (
                  <Bar dataKey="expenses" name="Expenses" fill="#DC2626" radius={[4, 4, 0, 0]} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="min-w-0 card-elevated p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="section-title">Sales & Purchase Volume</h2>
              <p className="text-xs text-muted-foreground">
                Last six calendar months · invoices and purchases
              </p>
            </div>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartSeries}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--color-border)"
                  vertical={false}
                />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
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
                {canViewSales && (
                  <Bar dataKey="sales" name="Sales" fill="#16A34A" radius={[4, 4, 0, 0]} />
                )}
                {can("profits:view") && can("purchases:read") && (
                  <Bar dataKey="purchases" name="Purchases" fill="#64748B" radius={[4, 4, 0, 0]} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="min-w-0 card-elevated p-5">
          <div className="mb-4">
            <h2 className="section-title">Revenue Trend</h2>
            <p className="text-xs text-muted-foreground">
              Last six calendar months · invoice revenue
            </p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartSeries}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--color-border)"
                  vertical={false}
                />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: "var(--color-muted-foreground)" }}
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
                {canViewSales && (
                  <Area
                    type="monotone"
                    dataKey="sales"
                    name="Revenue"
                    stroke="#2563EB"
                    fill="#2563EB"
                    fillOpacity={0.12}
                    strokeWidth={2}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="min-w-0 card-elevated p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="section-title">Expense Breakdown</h2>
              <p className="text-xs text-muted-foreground">
                {canViewReports ? "Selected period" : "Recent expenses only"}
              </p>
            </div>
            {can("expenses:read") && (
              <Link to="/expenses" className="text-xs font-medium text-primary hover:underline">
                View all
              </Link>
            )}
          </div>
          {expenseBreakdown.length === 0 ? (
            <div className="flex h-60 items-center justify-center text-xs text-muted-foreground">
              {!can("expenses:read")
                ? "Expense access is restricted."
                : canViewReports && !totals
                  ? "Selected period unavailable."
                  : "No categorized expenses recorded."}
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 items-center gap-4 sm:h-60">
              <div className="h-48 sm:h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expenseBreakdown}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {expenseBreakdown.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--color-card)",
                        borderColor: "var(--color-border)",
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 text-xs">
                {expenseBreakdown.map((item, idx) => (
                  <div key={item.name} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="font-mono font-medium">{item.value.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Operational Widgets Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Recent Transactions */}
        <div className="min-w-0 card-elevated p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="section-title">Recent Transactions</h2>
            {canViewSales && (
              <Link to="/sales" className="text-xs font-medium text-primary hover:underline">
                Sales →
              </Link>
            )}
          </div>
          {recentTransactions.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No recent transactions.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {recentTransactions.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{tx.title}</div>
                    <div className="text-muted-foreground">
                      {tx.kind} · {new Date(tx.date).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`font-mono font-semibold ${tx.amountMinor >= 0 ? "text-success" : "text-destructive"}`}
                    >
                      {formatNepaliNumber(tx.amountMinor, currency)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Outstanding Payments */}
        <div className="min-w-0 card-elevated p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="section-title">Outstanding Balances</h2>
            {canViewParties && (
              <Link to="/parties" className="text-xs font-medium text-primary hover:underline">
                Khata →
              </Link>
            )}
          </div>
          {outstandingParties.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              {canViewParties
                ? partiesQuery.isPending
                  ? "Loading balances…"
                  : partiesQuery.isError
                    ? "Could not load balances."
                    : "All party accounts are settled."
                : "Party ledger access is restricted."}
            </p>
          ) : (
            <div className="divide-y divide-border">
              {outstandingParties.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{p.name}</div>
                    <div className="text-muted-foreground capitalize">{p.type}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`font-mono font-semibold ${p.current_balance_minor > 0 ? "text-success" : "text-destructive"}`}
                    >
                      {formatNepaliNumber(Math.abs(p.current_balance_minor), currency)}
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      {p.current_balance_minor > 0 ? "To collect" : "To pay"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Account Balances */}
        <div className="min-w-0 card-elevated p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="section-title flex items-center gap-1.5">
              <Landmark className="h-4 w-4 text-muted-foreground" /> Account Balances
            </h2>
            {canViewAccounts && (
              <Link
                to="/business-accounts"
                className="text-xs font-medium text-primary hover:underline"
              >
                Manage →
              </Link>
            )}
          </div>
          {(accountsQuery.data?.accounts ?? []).length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              {canViewAccounts
                ? accountsQuery.isPending
                  ? "Loading accounts…"
                  : accountsQuery.isError
                    ? "Could not load accounts."
                    : "No accounts configured."
                : "Account access is restricted."}
            </p>
          ) : (
            <div className="divide-y divide-border">
              {(accountsQuery.data?.accounts ?? []).map((a) => (
                <div key={a.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <div className="font-medium">{a.name}</div>
                    <div className="text-muted-foreground capitalize">{a.account_type}</div>
                  </div>
                  <div className="font-mono font-semibold">
                    {formatNepaliNumber(a.current_balance_minor, currency)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Low Stock Products */}
        <div className="min-w-0 card-elevated p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="section-title flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-warning" /> Low Stock Products
            </h2>
            {can("inventory:read") && (
              <Link to="/inventory" className="text-xs font-medium text-primary hover:underline">
                Inventory →
              </Link>
            )}
          </div>
          {dash.lowStockProducts.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              {can("inventory:read") ? "No low-stock items." : "Inventory access is restricted."}
            </p>
          ) : (
            <div className="divide-y divide-border">
              {dash.lowStockProducts.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{p.name}</div>
                    <div className="text-muted-foreground">
                      Min threshold: {p.min_stock_threshold}
                    </div>
                  </div>
                  <StatusBadge
                    status={Number(p.current_stock) <= 0 ? "out_of_stock" : "low_stock"}
                    label={`${p.current_stock} ${p.unit}`}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Products · Loaded Invoices */}
        <div className="min-w-0 card-elevated p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="section-title flex items-center gap-1.5">
              <Package className="h-4 w-4 text-muted-foreground" /> Top-Selling Products
            </h2>
            {canViewReports && (
              <Link to="/reports" className="text-xs font-medium text-primary hover:underline">
                Reports →
              </Link>
            )}
          </div>
          {topSellingProducts.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              {canViewSales
                ? salesQuery.isPending
                  ? "Loading sales…"
                  : salesQuery.isError
                    ? "Could not load sales."
                    : "No invoiced items yet."
                : "Sales access is restricted."}
            </p>
          ) : (
            <div className="divide-y divide-border">
              {topSellingProducts.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{item.name}</div>
                    <div className="text-muted-foreground">{item.qty} units sold</div>
                  </div>
                  <div className="font-mono font-semibold">
                    {formatNepaliNumber(item.revenueMinor, currency)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Business Activity */}
        <div className="min-w-0 card-elevated p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="section-title">Recent Activity</h2>
            {canManageStaff && (
              <Link to="/staff" className="text-xs font-medium text-primary hover:underline">
                Audit log →
              </Link>
            )}
          </div>
          {!canManageStaff ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              Audit logs are visible to Owner / Staff admins.
            </p>
          ) : (staffQuery.data?.logs ?? []).length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">No logged events yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {(staffQuery.data?.logs ?? [])
                .slice(0, 5)
                .map(
                  (l: { id: string; action: string; entity_type: string; created_at: string }) => (
                    <div
                      key={l.id}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-medium truncate">{l.action}</div>
                        <div className="text-muted-foreground">{l.entity_type}</div>
                      </div>
                      <div className="text-muted-foreground shrink-0">
                        {new Date(l.created_at).toLocaleDateString()}
                      </div>
                    </div>
                  ),
                )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
