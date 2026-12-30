import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { pendingAuthDestination } from "@/lib/auth-redirect";
import { supabase } from "@/integrations/supabase/client";
import { BusinessPreview } from "@/components/BusinessPreview";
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
    title: "Staff Access & Audit Logs",
    desc: "Owner, manager, cashier, accountant and custom permissions.",
  },
  {
    icon: FileText,
    title: "Bills & Receipt Vault",
    desc: "Keep supplier bills and expense receipts together with your records.",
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

  useEffect(() => {
    // Supabase may fall back to the Site URL if the callback is not allowlisted.
    // Wait for the SDK's PKCE exchange, then continue via the verified auth route.
    if (!pendingAuthDestination() && !new URLSearchParams(window.location.search).has("code"))
      return;
    if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)
      return;
    let active = true;
    void supabase.auth
      .getSession()
      .then(() => {
        if (active) window.location.replace("/auth");
      })
      .catch(() => {
        if (active) window.location.replace("/auth");
      });
    return () => {
      active = false;
    };
  }, []);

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
              How it works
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
            <Button asChild variant="outline" size="sm" className="h-8 text-xs">
              <Link to="/auth">Sign in</Link>
            </Button>
            <Button asChild size="sm" className="h-8 text-xs">
              <Link to="/auth" search={{ mode: "signup" }}>
                Get Started <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          <button
            type="button"
            aria-label="Toggle menu"
            aria-expanded={mobileMenuOpen}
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
              <Button asChild variant="outline" className="min-h-11 flex-1" size="sm">
                <Link to="/auth">Sign in</Link>
              </Button>
              <Button asChild className="min-h-11 flex-1" size="sm">
                <Link to="/auth" search={{ mode: "signup" }}>
                  Get Started
                </Link>
              </Button>
            </div>
          </div>
        )}
      </header>

      <main>
        {/* Hero */}
        <section className="bg-gradient-to-br from-background via-background to-teal-50/70 dark:to-teal-950/30">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12 lg:items-center lg:py-24">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-sm font-semibold text-teal-700 dark:text-teal-300">
                Made for Nepal’s small businesses
              </p>
              <h1 className="text-4xl font-bold leading-tight tracking-tight sm:text-5xl lg:text-[54px] lg:leading-[1.1]">
                Run your business{" "}
                <span className="text-teal-700 dark:text-teal-300">with confidence.</span>
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                Create VAT invoices, manage stock, keep customer and supplier khata, and follow your
                cash flow in one workspace.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  asChild
                  size="default"
                  className="min-h-12 bg-teal-700 px-5 text-white hover:bg-teal-800"
                >
                  <Link to="/auth" search={{ mode: "signup" }}>
                    Create Business Workspace{" "}
                    <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="default" className="min-h-12">
                  <a href="#features">Explore Capabilities</a>
                </Button>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-6">
              <BusinessPreview />
            </div>
          </div>
        </section>

        {/* Everyday workflow */}
        <section
          id="workflow"
          className="scroll-mt-20 border-y border-border bg-card py-12 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              From your first invoice to month-end
            </h2>
            <div className="mt-7 grid gap-4 sm:grid-cols-3">
              {[
                {
                  icon: Receipt,
                  title: "Record a sale",
                  text: "Create an invoice and track received or outstanding payments.",
                },
                {
                  icon: Package,
                  title: "Keep stock in order",
                  text: "Record purchases, stock changes and low-stock alerts.",
                },
                {
                  icon: BarChart3,
                  title: "Understand your business",
                  text: "Review sales, expenses, party balances and financial reports.",
                },
              ].map((item) => (
                <article
                  key={item.title}
                  className="rounded-2xl border border-border bg-background p-5"
                >
                  <div className="mb-3 grid size-10 place-items-center rounded-xl bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200">
                    <item.icon className="size-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-semibold">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
          <div className="max-w-2xl">
            <h2 className="page-title">Complete operational suite</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Everything you need for day-to-day bookkeeping, purchasing and inventory.
            </p>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {visibleFeatures.map((f) => (
              <div
                key={f.title}
                className="rounded-2xl border border-border bg-card p-5 space-y-3 transition-colors hover:border-teal-600/50"
              >
                <div className="grid size-11 place-items-center rounded-xl bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200">
                  <f.icon className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-semibold">{f.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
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
                  <Button
                    asChild
                    variant={plan.featured ? "default" : "outline"}
                    className="mt-6 min-h-11 w-full"
                    size="sm"
                  >
                    <Link to="/auth" search={{ mode: "signup" }}>
                      Get Started
                    </Link>
                  </Button>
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
                    aria-expanded={isOpen}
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
