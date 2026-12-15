import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Bell,
  Building2,
  Check,
  ChevronDown,
  CreditCard,
  FileSpreadsheet,
  FileText,
  Landmark,
  Menu,
  Package,
  Plus,
  Receipt,
  ShieldCheck,
  Store,
  TrendingUp,
  Users,
  X,
} from "lucide-react";

export const Route = createFileRoute("/")({
  component: MarketingLanding,
});

const INDUSTRIES = [
  "Kirana & General Store",
  "Electronics & Mobile",
  "Hardware & Sanitary",
  "Clothing & Apparel",
  "Pharmacy & Healthcare",
  "Food & Beverages",
  "Auto Parts & Garage",
  "Stationery & Books",
  "Cosmetics & Salon",
  "Furniture & Decor",
  "Agriculture & Agrovet",
  "Wholesale & Distribution",
  "Printing & Press",
  "IT & Computer Services",
];

const CORE_FEATURES = [
  {
    icon: Receipt,
    title: "Sales & GST/VAT Billing",
    desc: "Create multi-item invoices, quotations, and returns with automatic tax, discount, and partial payment math.",
  },
  {
    icon: Users,
    title: "Customer & Supplier Khata",
    desc: "Track credit & debit ledgers, opening balances, payment collections, and printable account statements.",
  },
  {
    icon: Package,
    title: "Real-Time Inventory",
    desc: "SKU & barcode catalog, purchase/selling/wholesale prices, stock adjustments, and automatic low-stock alerts.",
  },
  {
    icon: BarChart3,
    title: "20+ Business Reports",
    desc: "Live Profit & Loss, cash flow, inventory valuation, stock movements, and party balances from DB records.",
  },
  {
    icon: Landmark,
    title: "Cash & Bank Accounts",
    desc: "Monitor cash-in-hand, multiple bank accounts, digital wallets, inter-account transfers, and reconciliation.",
  },
  {
    icon: ShieldCheck,
    title: "Multi-Staff RBAC",
    desc: "Invite Managers, Cashiers, and Accountants with role-based permissions and activity audit trails.",
  },
  {
    icon: FileText,
    title: "Receipts & Document Vault",
    desc: "Upload supplier bills and expense receipts, attach them to entries, and preview securely anytime.",
  },
  {
    icon: Bell,
    title: "Smart Payment Reminders",
    desc: "In-app overdue alerts plus shareable reminder workflows with honest provider status tracking.",
  },
];

const EXTRA_FEATURES = [
  {
    icon: Building2,
    title: "Multi-Business Switching",
    desc: "Manage multiple shops or branches under a single login with strict tenant data isolation.",
  },
  {
    icon: FileSpreadsheet,
    title: "PDF & CSV/Excel Export",
    desc: "Print thermal/A4 invoices and export any ledger or financial report for your accountant.",
  },
  {
    icon: CreditCard,
    title: "Partial Payments & Dues",
    desc: "Track paid, partial, and unpaid statuses on every invoice and supplier bill automatically.",
  },
  {
    icon: TrendingUp,
    title: "Expense Categorization",
    desc: "Log rent, salaries, transport, and utilities with category filtering and monthly comparisons.",
  },
];

const FAQS = [
  {
    q: "Do I need formal accounting knowledge to use KhataFlow?",
    a: "No. Recording a sale, purchase, expense, or customer payment automatically updates stock levels, party ledger balances, cash/bank accounts, and Profit & Loss reports.",
  },
  {
    q: "How does multi-staff permission control work?",
    a: "Business owners can invite team members as Managers, Cashiers, or Accountants. Cashiers can bill customers without seeing sensitive profit margins or altering business settings.",
  },
  {
    q: "Are inventory and party ledgers updated atomically?",
    a: "Yes. Sales, returns, purchases, and payments run inside PostgreSQL database transactions so stock counts, customer dues, and cash balances always stay consistent.",
  },
  {
    q: "Can I export invoices and reports?",
    a: "Yes. Every invoice supports print/PDF layout and every report supports CSV export and printable statements.",
  },
  {
    q: "How are multiple businesses isolated?",
    a: "Every record is scoped to a business ID and protected by PostgreSQL Row-Level Security (RLS) policies and server-side RBAC checks.",
  },
  {
    q: "Is personal finance tracking also supported?",
    a: "Yes. You can switch workspace modes anytime between Business Operations and Personal Finance inside the authenticated app.",
  },
];

function MarketingLanding() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [showAllFeatures, setShowAllFeatures] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const visibleFeatures = showAllFeatures ? [...CORE_FEATURES, ...EXTRA_FEATURES] : CORE_FEATURES;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Sticky 80px Header */}
      <header className="sticky top-0 z-40 h-20 bg-background/95 backdrop-blur border-b border-border">
        <div className="mx-auto flex h-full w-[92%] xl:max-w-[1200px] items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Store className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold tracking-tight">KhataFlow</span>
          </Link>

          <nav className="hidden lg:flex items-center gap-8 text-sm font-medium text-muted-foreground">
            <a href="#top" className="text-foreground hover:text-primary transition">
              Home
            </a>
            <a href="#features" className="hover:text-primary transition">
              Features
            </a>
            <div className="relative">
              <button
                type="button"
                onClick={() => setResourcesOpen((v) => !v)}
                className="inline-flex items-center gap-1 hover:text-primary transition"
              >
                Resources <ChevronDown className="h-4 w-4" />
              </button>
              {resourcesOpen && (
                <div
                  onMouseLeave={() => setResourcesOpen(false)}
                  className="absolute left-0 top-9 w-64 rounded-2xl border border-border bg-card p-2 shadow-lg"
                >
                  <a
                    href="#workflow"
                    onClick={() => setResourcesOpen(false)}
                    className="block rounded-lg px-3 py-2 hover:bg-muted"
                  >
                    <div className="text-sm font-semibold text-foreground">Workflows</div>
                    <div className="text-xs text-muted-foreground">Billing, stock & khata guides</div>
                  </a>
                  <a
                    href="#pricing"
                    onClick={() => setResourcesOpen(false)}
                    className="block rounded-lg px-3 py-2 hover:bg-muted"
                  >
                    <div className="text-sm font-semibold text-foreground">Plans & Tiers</div>
                    <div className="text-xs text-muted-foreground">Compare Starter & Pro</div>
                  </a>
                  <a
                    href="#faqs"
                    onClick={() => setResourcesOpen(false)}
                    className="block rounded-lg px-3 py-2 hover:bg-muted"
                  >
                    <div className="text-sm font-semibold text-foreground">FAQs</div>
                    <div className="text-xs text-muted-foreground">Frequently asked questions</div>
                  </a>
                </div>
              )}
            </div>
            <a href="#pricing" className="hover:text-primary transition">
              Pricing
            </a>
            <a href="#faqs" className="hover:text-primary transition">
              FAQs
            </a>
          </nav>

          <div className="hidden lg:flex items-center gap-3">
            <Link
              to="/auth"
              className="rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted transition"
            >
              Sign In
            </Link>
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary-action px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 transition"
            >
              Get Started <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <button
            type="button"
            aria-label="Toggle Menu"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden rounded-lg border border-border p-2"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-b border-border bg-card px-5 py-4 space-y-3">
            <a href="#features" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium">
              Features
            </a>
            <a href="#pricing" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium">
              Pricing
            </a>
            <a href="#faqs" onClick={() => setMobileMenuOpen(false)} className="block text-sm font-medium">
              FAQs
            </a>
            <div className="pt-2 flex flex-col gap-2">
              <Link
                to="/auth"
                className="w-full text-center rounded-lg border border-border py-2.5 text-sm font-semibold"
              >
                Sign In
              </Link>
              <Link
                to="/auth"
                search={{ mode: "signup" }}
                className="w-full text-center rounded-lg bg-primary-action py-2.5 text-sm font-semibold text-white"
              >
                Get Started Free
              </Link>
            </div>
          </div>
        )}
      </header>

      <main id="top">
        {/* Hero */}
        <section className="mx-auto w-[92%] xl:max-w-[1200px] py-14 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6 text-center lg:text-left">
              <span className="inline-flex items-center gap-2 rounded-full bg-accent px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-primary">
                <ShieldCheck className="h-4 w-4" /> Built for Modern SMEs & Shops
              </span>
              <h1 className="mt-5 text-[28px] leading-[40px] sm:text-4xl lg:text-[40px] lg:leading-[54px] font-bold tracking-[-0.5px]">
                Manage Your Business Anytime, Anywhere
              </h1>
              <p className="mt-4 text-sm sm:text-base text-muted-foreground leading-relaxed max-w-xl mx-auto lg:mx-0">
                KhataFlow brings billing, real-time inventory, customer & supplier ledgers, cash/bank
                accounts, and profit reports into one fast workspace—without accounting complexity.
              </p>
              <div className="mt-7 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3">
                <Link
                  to="/auth"
                  search={{ mode: "signup" }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-primary-action px-6 py-3 text-sm font-semibold text-white hover:opacity-95 transition"
                >
                  Launch Web Workspace <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#features"
                  className="w-full sm:w-auto inline-flex items-center justify-center rounded-lg border border-border px-6 py-3 text-sm font-semibold hover:bg-muted transition"
                >
                  Explore All Modules
                </a>
              </div>
            </div>

            {/* Original Interactive-Style Dashboard Preview Card */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Live Business Snapshot</p>
                    <p className="text-sm font-bold">Himalayan Traders Pvt. Ltd.</p>
                  </div>
                  <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-primary">
                    Active FY 2083/84
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="text-xs text-muted-foreground">Monthly Sales</p>
                    <p className="mt-1 text-lg font-bold tabular text-primary">रू 4,82,500</p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="text-xs text-muted-foreground">Net Profit</p>
                    <p className="mt-1 text-lg font-bold tabular">रू 1,14,200</p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="text-xs text-muted-foreground">To Collect (Receivable)</p>
                    <p className="mt-1 text-base font-bold tabular text-primary">रू 68,400</p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="text-xs text-muted-foreground">Low Stock Items</p>
                    <p className="mt-1 text-base font-bold tabular text-warning">4 SKUs Alert</p>
                  </div>
                </div>
                <div className="mt-4 rounded-xl border border-border bg-card p-3.5 flex items-center justify-between text-xs">
                  <span className="font-medium">INV-1048 · Aarav Kirana (Partial)</span>
                  <span className="font-mono font-semibold text-primary">Due रू 4,500</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Industry Marquee */}
        <section className="border-y border-border bg-surface py-8 overflow-hidden">
          <p className="text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-5">
            Built for Every Growing Business
          </p>
          <div className="animate-marquee gap-3">
            {[...INDUSTRIES, ...INDUSTRIES].map((ind, idx) => (
              <div
                key={`${ind}-${idx}`}
                className="shrink-0 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-foreground"
              >
                {ind}
              </div>
            ))}
          </div>
        </section>

        {/* Paper vs Digital Comparison */}
        <section id="workflow" className="mx-auto w-[92%] xl:max-w-[1200px] py-16">
          <div className="text-center max-w-2xl mx-auto">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              Why KhataFlow?
            </span>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">
              The simplest way to modernize your business books
            </h2>
          </div>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-border bg-surface p-6">
              <h3 className="text-lg font-bold text-destructive">Traditional Paper Khata</h3>
              <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
                <li>• Risk of damaged, lost, or mismatched registers</li>
                <li>• Manual stock counting & unexpected stock-outs</li>
                <li>• Hours spent calculating monthly profit & customer dues</li>
                <li>• No staff permission control or remote access</li>
              </ul>
            </div>
            <div className="rounded-2xl border border-primary/40 bg-accent/40 p-6">
              <h3 className="text-lg font-bold text-primary">KhataFlow Cloud Platform</h3>
              <ul className="mt-4 space-y-2.5 text-sm text-foreground">
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-primary" /> Real-time cloud sync with Row-Level Security
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-primary" /> Automatic stock deduction & low-stock alerts
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-primary" /> Instant customer/supplier ledgers & PDF invoices
                </li>
                <li className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-primary" /> Staff RBAC roles & immutable audit logs
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Features Grid */}
        <section id="features" className="mx-auto w-[92%] xl:max-w-[1200px] py-14">
          <div className="text-center max-w-2xl mx-auto">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              Key Features
            </span>
            <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">
              All-in-One Business Management Suite
            </h2>
            <p className="mt-2 text-sm sm:text-base text-muted-foreground">
              Everything required to run billing, inventory, accounts, and team permissions in one place.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {visibleFeatures.map((f) => (
              <div key={f.title} className="rounded-2xl border border-border bg-card p-6 transition hover:border-primary/50">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-accent text-primary">
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold">{f.title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => setShowAllFeatures((v) => !v)}
              className="rounded-lg border border-border px-5 py-2.5 text-sm font-semibold hover:bg-muted transition"
            >
              {showAllFeatures ? "View Less Features" : "View All Features"}
            </button>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="bg-surface border-y border-border py-16">
          <div className="mx-auto w-[92%] xl:max-w-[1200px]">
            <div className="text-center max-w-2xl mx-auto">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                Transparent Plans
              </span>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight">
                Start Free, Scale With Your Team
              </h2>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {[
                {
                  name: "Starter",
                  price: "Free",
                  desc: "For solo shopkeepers getting off paper ledgers.",
                  items: ["1 Business", "Sales, Purchases & Expenses", "Customer & Supplier Khata", "Basic Inventory"],
                  cta: "Start Free",
                  featured: false,
                },
                {
                  name: "Growth",
                  price: "रू 2,300 / yr",
                  desc: "For growing retail shops with staff & receipts.",
                  items: ["Everything in Starter", "Up to 3 Staff Roles", "Receipt & Bill Vault", "Custom Invoice Branding"],
                  cta: "Get Started",
                  featured: false,
                },
                {
                  name: "Business Pro",
                  price: "रू 5,999 / yr",
                  desc: "Full multi-business web & team command center.",
                  items: ["Up to 5 Businesses + Staff RBAC", "Full P&L & Valuation Reports", "PDF & CSV/Excel Exports", "Audit Logs & Alerts"],
                  cta: "Launch Pro Trial",
                  featured: true,
                },
              ].map((plan) => (
                <div
                  key={plan.name}
                  className={`rounded-2xl border p-6 bg-card flex flex-col ${
                    plan.featured ? "border-primary ring-2 ring-primary/15" : "border-border"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold">{plan.name}</h3>
                    {plan.featured && (
                      <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-primary">
                        Popular
                      </span>
                    )}
                  </div>
                  <p className="mt-3 text-2xl font-bold tabular">{plan.price}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{plan.desc}</p>
                  <ul className="mt-5 space-y-2 text-sm flex-1">
                    {plan.items.map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <Check className="h-4 w-4 text-primary shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    to="/auth"
                    search={{ mode: "signup" }}
                    className={`mt-6 w-full text-center rounded-lg py-2.5 text-sm font-semibold transition ${
                      plan.featured
                        ? "bg-primary-action text-white hover:opacity-95"
                        : "border border-border hover:bg-muted"
                    }`}
                  >
                    {plan.cta}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQs */}
        <section id="faqs" className="mx-auto w-[92%] xl:max-w-[1200px] py-16">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Frequently Asked Questions
            </h2>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-2">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.q} className="rounded-2xl border border-border bg-card p-5">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-3 text-left font-semibold text-sm sm:text-base"
                  >
                    <span>{faq.q}</span>
                    <Plus
                      className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? "rotate-45 text-primary" : ""}`}
                    />
                  </button>
                  {isOpen && <p className="mt-3 text-sm text-muted-foreground leading-relaxed">{faq.a}</p>}
                </div>
              );
            })}
          </div>
        </section>

        {/* Bottom CTA Banner */}
        <section className="mx-auto w-[92%] xl:max-w-[1200px] pb-16">
          <div className="rounded-2xl bg-primary-action px-6 py-10 sm:px-12 text-white flex flex-col md:flex-row items-center justify-between gap-6">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold">Start Managing Your Business Today</h2>
              <p className="mt-2 text-sm sm:text-base text-white/90 max-w-xl">
                Create your business workspace in under 60 seconds with pre-configured accounts, tax rules, and reports.
              </p>
            </div>
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="shrink-0 rounded-lg bg-white px-6 py-3 text-sm font-bold text-primary hover:bg-white/90 transition"
            >
              Create Free Business Account
            </Link>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-surface py-12">
        <div className="mx-auto w-[92%] xl:max-w-[1200px] grid gap-8 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div>
            <div className="flex items-center gap-2 font-bold text-base">
              <Store className="h-5 w-5 text-primary" /> KhataFlow
            </div>
            <p className="mt-3 text-xs text-muted-foreground leading-relaxed">
              Modern business bookkeeping, invoicing, party khata, and inventory management built on
              ACID-safe PostgreSQL accounting.
            </p>
          </div>
          <div>
            <p className="font-semibold mb-3">Platform</p>
            <ul className="space-y-2 text-xs text-muted-foreground">
              <li><a href="#features" className="hover:text-foreground">Sales & Billing</a></li>
              <li><a href="#features" className="hover:text-foreground">Inventory Tracking</a></li>
              <li><a href="#features" className="hover:text-foreground">Party Ledgers</a></li>
              <li><a href="#pricing" className="hover:text-foreground">Pricing Plans</a></li>
            </ul>
          </div>
          <div>
            <p className="font-semibold mb-3">Resources</p>
            <ul className="space-y-2 text-xs text-muted-foreground">
              <li><a href="#workflow" className="hover:text-foreground">Workflows</a></li>
              <li><a href="#faqs" className="hover:text-foreground">FAQs</a></li>
              <li><Link to="/auth" className="hover:text-foreground">Web Portal Login</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-semibold mb-3">Get Started</p>
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary-action px-4 py-2 text-xs font-semibold text-white"
            >
              Open Web App <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
        <div className="mx-auto w-[92%] xl:max-w-[1200px] mt-10 pt-6 border-t border-border text-xs text-muted-foreground flex flex-wrap justify-between gap-2">
          <span>© {new Date().getFullYear()} KhataFlow Business Suite.</span>
          <span>Powered by Ledgerly Architecture (TanStack Start + Supabase RLS)</span>
        </div>
      </footer>
    </div>
  );
}
