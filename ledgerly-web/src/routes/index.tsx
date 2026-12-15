import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTheme } from "@/hooks/useTheme";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  BarChart3,
  Bell,
  Building2,
  Check,
  FileSpreadsheet,
  FileText,
  Landmark,
  Menu,
  Moon,
  Package,
  Plus,
  Receipt,
  ShieldCheck,
  Store,
  Sun,
  TrendingUp,
  Users,
  X,
} from "lucide-react";

export const Route = createFileRoute("/")({
  component: MarketingLanding,
});

const CORE_FEATURES = [
  {
    icon: Receipt,
    title: "Sales & Tax Invoicing",
    desc: "Multi-item invoices, quotations, discounts, tax rates, partial payments, and PDF printing.",
  },
  {
    icon: Users,
    title: "Customer & Supplier Khata",
    desc: "Credit/debit running ledgers, opening balances, payment collection, and printable statements.",
  },
  {
    icon: Package,
    title: "Real-Time Inventory",
    desc: "SKU & barcode catalog, purchase/selling pricing, stock adjustments, and low-stock alerts.",
  },
  {
    icon: BarChart3,
    title: "Financial Reports & P&L",
    desc: "Live Profit & Loss, cash flow, inventory valuation, and CSV/PDF export from persisted rows.",
  },
  {
    icon: Landmark,
    title: "Cash & Bank Accounts",
    desc: "Track cash-in-hand, bank accounts, digital wallets, transfers, and reconciliation.",
  },
  {
    icon: ShieldCheck,
    title: "Staff RBAC & Audit Logs",
    desc: "Owner, Manager, Cashier, Accountant, and custom roles with PostgreSQL Row-Level Security.",
  },
  {
    icon: FileText,
    title: "Bills & Receipt Vault",
    desc: "Upload supplier bills and expense receipts to encrypted storage with signed previews.",
  },
  {
    icon: Bell,
    title: "Operational Alerts",
    desc: "In-app low-stock notifications and due reminders with honest external provider status.",
  },
];

const EXTRA_FEATURES = [
  {
    icon: Building2,
    title: "Multi-Business Isolation",
    desc: "Manage multiple shops or branches under one login with strict tenant boundaries.",
  },
  {
    icon: FileSpreadsheet,
    title: "CSV & Print Exports",
    desc: "Export any financial report or party statement cleanly for audits and filing.",
  },
  {
    icon: TrendingUp,
    title: "Expense Tracking",
    desc: "Categorized operating expenses with date/category filtering and account deductions.",
  },
  {
    icon: Store,
    title: "Sales & Purchase Returns",
    desc: "Atomically reverse stock movements, party balances, and account refunds.",
  },
];

const FAQS = [
  {
    q: "Do I need accounting expertise to run KhataFlow?",
    a: "No. Recording sales, purchases, expenses, or payments automatically updates stock quantities, party ledgers, cash/bank accounts, and Profit & Loss statements.",
  },
  {
    q: "How are staff permissions enforced?",
    a: "Role permissions are checked both in the UI and in PostgreSQL RLS / server functions. Cashiers can issue invoices without viewing profit margins or changing settings.",
  },
  {
    q: "Are inventory and ledger updates atomic?",
    a: "Yes. Multi-table writes execute inside PostgreSQL transactions so stock counts, customer balances, and cash accounts cannot drift out of sync.",
  },
  {
    q: "Does it support both Light and Dark mode?",
    a: "Yes. Both light and dark themes are tuned for long daily operational sessions with accessible contrast.",
  },
];

function MarketingLanding() {
  const { theme, setTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showAllFeatures, setShowAllFeatures] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const visibleFeatures = showAllFeatures ? [...CORE_FEATURES, ...EXTRA_FEATURES] : CORE_FEATURES;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="sticky top-0 z-40 h-16 glass">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex min-h-11 sm:min-h-0 items-center gap-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Store className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold tracking-tight">KhataFlow</span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-muted-foreground">
            <a href="#features" className="hover:text-foreground transition-colors">
              Features
            </a>
            <a href="#workflow" className="hover:text-foreground transition-colors">
              Architecture
            </a>
            <a href="#pricing" className="hover:text-foreground transition-colors">
              Pricing
            </a>
            <a href="#faqs" className="hover:text-foreground transition-colors">
              FAQs
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label="Toggle theme"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Link to="/auth">
              <Button variant="outline" size="sm" className="h-8 text-xs">
                Sign in
              </Button>
            </Link>
            <Link to="/auth" search={{ mode: "signup" }}>
              <Button size="sm" className="h-8 text-xs">
                Get Started <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>

          <button
            type="button"
            aria-label="Toggle menu"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden grid h-11 w-11 place-items-center rounded-lg border border-border"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-b border-border bg-card px-4 py-4 space-y-1.5 shadow-lg">
            <a
              href="#features"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-11 items-center text-sm font-medium"
            >
              Features
            </a>
            <a
              href="#pricing"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-11 items-center text-sm font-medium"
            >
              Pricing
            </a>
            <a
              href="#faqs"
              onClick={() => setMobileMenuOpen(false)}
              className="flex min-h-11 items-center text-sm font-medium"
            >
              FAQs
            </a>
            <div className="flex gap-2 pt-2">
              <Link to="/auth" className="flex-1">
                <Button variant="outline" className="w-full" size="sm">
                  Sign in
                </Button>
              </Link>
              <Link to="/auth" search={{ mode: "signup" }} className="flex-1">
                <Button className="w-full" size="sm">
                  Get Started
                </Button>
              </Link>
            </div>
          </div>
        )}
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-primary" /> Multi-tenant SME accounting &
                inventory
              </div>
              <h1 className="text-3xl sm:text-4xl lg:text-[42px] lg:leading-[1.15] font-semibold tracking-tight">
                Financial clarity for modern shops and growing teams.
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-xl">
                Unify GST/VAT invoicing, real-time stock control, customer & supplier ledgers, cash
                & bank reconciliation, and role-based permissions in one fast workspace.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link to="/auth" search={{ mode: "signup" }}>
                  <Button size="default">
                    Create Business Workspace <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
                <a href="#features">
                  <Button variant="outline" size="default">
                    Explore Capabilities
                  </Button>
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="card-elevated p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <div className="text-xs text-muted-foreground">Workspace Preview</div>
                    <div className="text-sm font-semibold">Himalayan Traders Pvt. Ltd.</div>
                  </div>
                  <span className="rounded-md border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
                    Synced · RLS Active
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border p-3.5">
                    <div className="text-xs text-muted-foreground">Monthly Sales</div>
                    <div className="mt-1 text-xl font-semibold tabular-nums">रू 4,82,500</div>
                  </div>
                  <div className="rounded-lg border border-border p-3.5">
                    <div className="text-xs text-muted-foreground">Net Profit</div>
                    <div className="mt-1 text-xl font-semibold tabular-nums text-success">
                      रू 1,14,200
                    </div>
                  </div>
                  <div className="rounded-lg border border-border p-3.5">
                    <div className="text-xs text-muted-foreground">Receivables</div>
                    <div className="mt-1 text-base font-semibold tabular-nums">रू 68,400</div>
                  </div>
                  <div className="rounded-lg border border-border p-3.5">
                    <div className="text-xs text-muted-foreground">Inventory Alert</div>
                    <div className="mt-1 text-base font-semibold tabular-nums text-warning">
                      4 Low Stock
                    </div>
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                  <span className="font-medium">INV-1048 · Aarav Kirana (Partial)</span>
                  <span className="font-mono font-semibold text-destructive shrink-0">
                    Due रू 4,500
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Architecture Pillars */}
        <section id="workflow" className="border-y border-border bg-card/50 py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 grid gap-6 md:grid-cols-2">
            <div className="card-elevated p-6 space-y-3">
              <h2 className="section-title text-destructive">Paper Khata Bottlenecks</h2>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li>• Lost registers and manual arithmetic errors</li>
                <li>• Unexpected stock-outs with no threshold alerts</li>
                <li>• Hours reconciling customer dues at month-end</li>
                <li>• Zero audit trail when multiple staff handle cash</li>
              </ul>
            </div>
            <div className="card-elevated p-6 space-y-3 border-primary/30">
              <h2 className="section-title text-primary">KhataFlow Operational Guarantees</h2>
              <ul className="space-y-2 text-sm text-foreground">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-success" /> Integer minor-unit accounting (zero
                  float drift)
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-success" /> Atomic Postgres RPCs for sales, returns
                  & stock
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-success" /> Role-based permissions & activity audit
                  logs
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-success" /> Multi-tenant Row-Level Security per
                  business
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
          <div className="max-w-2xl">
            <h2 className="page-title">Complete operational suite</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Every module connects to a single relational ledger—no disconnected spreadsheets.
            </p>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {visibleFeatures.map((f) => (
              <div key={f.title} className="card-elevated p-5 space-y-2.5">
                <div className="grid h-9 w-9 place-items-center rounded-lg border border-border bg-muted/60 text-primary">
                  <f.icon className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-semibold">{f.title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
          <div className="mt-6">
            <Button variant="outline" size="sm" onClick={() => setShowAllFeatures((v) => !v)}>
              {showAllFeatures ? "Show Fewer Modules" : "View All Modules"}
            </Button>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="border-y border-border bg-card/50 py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="page-title">Simple, transparent plans</h2>
            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {[
                {
                  name: "Starter",
                  price: "Free",
                  desc: "Solo shopkeepers digitizing daily records.",
                  items: [
                    "1 Business",
                    "Sales, Purchases & Expenses",
                    "Party Khata",
                    "Basic Inventory",
                  ],
                  featured: false,
                },
                {
                  name: "Growth",
                  price: "रू 2,300 / yr",
                  desc: "Growing shops with staff & document storage.",
                  items: [
                    "Everything in Starter",
                    "Staff RBAC Roles",
                    "Receipt Vault",
                    "Custom Invoice Branding",
                  ],
                  featured: false,
                },
                {
                  name: "Business Pro",
                  price: "रू 5,999 / yr",
                  desc: "Multi-business operations & full analytics.",
                  items: [
                    "Multi-Business Switching",
                    "Custom Role Builder",
                    "Full P&L & Valuation",
                    "CSV & PDF Exports",
                  ],
                  featured: true,
                },
              ].map((plan) => (
                <div
                  key={plan.name}
                  className={`card-elevated p-6 flex flex-col ${plan.featured ? "border-primary ring-1 ring-primary/20" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold">{plan.name}</h3>
                    {plan.featured && (
                      <span className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                        Recommended
                      </span>
                    )}
                  </div>
                  <div className="mt-3 text-2xl font-semibold tabular-nums">{plan.price}</div>
                  <p className="mt-1 text-xs text-muted-foreground">{plan.desc}</p>
                  <ul className="mt-5 space-y-2 text-xs flex-1">
                    {plan.items.map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <Check className="h-3.5 w-3.5 text-success shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <Link to="/auth" search={{ mode: "signup" }} className="mt-6">
                    <Button
                      variant={plan.featured ? "default" : "outline"}
                      className="w-full"
                      size="sm"
                    >
                      Get Started
                    </Button>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQs */}
        <section id="faqs" className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
          <h2 className="page-title">Frequently Asked Questions</h2>
          <div className="mt-6 grid gap-3 md:grid-cols-2">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.q} className="card-elevated p-4">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex min-h-11 sm:min-h-0 w-full items-center justify-between gap-3 text-left text-sm font-medium"
                  >
                    <span>{faq.q}</span>
                    <Plus
                      className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? "rotate-45 text-primary" : ""}`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2.5 text-xs text-muted-foreground leading-relaxed">{faq.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} KhataFlow Business Platform</span>
          <div className="flex items-center gap-4">
            <Link
              to="/auth"
              className="inline-flex min-h-11 sm:min-h-0 items-center hover:text-foreground"
            >
              Sign in
            </Link>
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="inline-flex min-h-11 sm:min-h-0 items-center hover:text-foreground"
            >
              Create account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
