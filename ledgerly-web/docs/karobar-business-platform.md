# KhataFlow Business Management Platform — Architecture, PRD & Deployment Guide

This document describes the Karobar-inspired multi-tenant SME Business Management Platform implemented inside `ledgerly-web` (**TanStack Start + React 19 + Supabase PostgreSQL/RLS**).

---

## 1. Product Requirements Summary (PRD)

- **Target Users:** SMEs, retail/wholesale shops, service providers, and multi-staff teams needing unified billing, inventory, party *khata* ledgers, cash/bank tracking, and financial reporting.
- **Roles:**
  - `Owner`: Full access including staff management, custom roles, settings, and P&L.
  - `Manager`: Day-to-day operations across sales, returns, purchases, inventory, expenses, parties, and reports.
  - `Cashier`: POS/sales invoicing, customer payments, stock lookup, expense entry, and receipt uploads (restricted from profit margins, staff, and settings).
  - `Accountant`: Read-only operational/financial access, P&L visibility, expense recording, and report exports.
- **Core Accounting Invariants:**
  - All monetary values stored in integer minor units (`BIGINT`, e.g., paisa/cents).
  - Multi-table operations (`sales`, `stock_movements`, `ledger_entries`, `account_transactions`, `activity_logs`) execute atomically inside PostgreSQL RPC functions (`SECURITY DEFINER` + `has_business_permission` checks).
  - External Email/SMS/WhatsApp dispatches check provider environment variables honestly (`not_configured` when unset).

---

## 2. Database Schema & ER Diagram

See [20260727000000_business_platform_v7.sql](../supabase/migrations/20260727000000_business_platform_v7.sql) for the full 25-table schema, RLS policies, indexes, and transactional RPCs.

```mermaid
erDiagram
    PROFILES ||--o{ BUSINESS_MEMBERS : joins
    BUSINESSES ||--o{ BUSINESS_MEMBERS : has
    ROLES ||--o{ BUSINESS_MEMBERS : assigned
    ROLES ||--o{ ROLE_PERMISSIONS : grants
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : defines
    BUSINESSES ||--|| BUSINESS_SETTINGS : configures

    BUSINESSES ||--o{ PARTIES : manages
    BUSINESSES ||--o{ PRODUCT_CATEGORIES : organizes
    BUSINESSES ||--o{ WAREHOUSES : operates
    PRODUCT_CATEGORIES ||--o{ PRODUCTS : categorizes
    BUSINESSES ||--o{ PRODUCTS : stocks
    PRODUCTS ||--o{ STOCK_MOVEMENTS : logs

    PARTIES ||--o{ SALES : buys
    SALES ||--o{ SALES_ITEMS : lines
    PRODUCTS ||--o{ SALES_ITEMS : sold
    SALES ||--o| INVOICES : issues

    PARTIES ||--o{ PURCHASES : supplies
    PURCHASES ||--o{ PURCHASE_ITEMS : lines
    PRODUCTS ||--o{ PURCHASE_ITEMS : bought

    BUSINESSES ||--o{ EXPENSE_CATEGORIES : defines
    EXPENSE_CATEGORIES ||--o{ EXPENSES : classifies

    BUSINESSES ||--o{ BUSINESS_ACCOUNTS : holds
    BUSINESS_ACCOUNTS ||--o{ ACCOUNT_TRANSACTIONS : records
    BUSINESSES ||--o{ PAYMENTS : settles
    PARTIES ||--o{ LEDGER_ENTRIES : posts
    BUSINESSES ||--o{ BUSINESS_ATTACHMENTS : stores
    BUSINESSES ||--o{ BUSINESS_NOTIFICATIONS : alerts
    BUSINESSES ||--o{ ACTIVITY_LOGS : audits
```

---

## 3. Installation & Local Setup

```bash
cd ledgerly-web
npm install
cp .env.example .env
```

Fill in `.env` (see [ledgerly-web/.env.example](../.env.example)):

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here
VITE_GOOGLE_CLIENT_ID=your_google_client_id_here
```

Push the database migrations (including `20260727000000_business_platform_v7.sql`):

```bash
npx supabase db push
```

Start the development server, run tests, and build:

```bash
npm run dev      # Local development server
npm run test     # Vitest unit & accounting test suite
npm run build    # Production client + Nitro SSR bundle
```

---

## 4. Deployment Guide

1. **Database:** Run `npx supabase db push` against your production Supabase project. Verify the `receipts` private storage bucket exists (created by prior migrations).
2. **Environment Variables:** Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and optional `VITE_GOOGLE_CLIENT_ID` on your hosting provider. Never expose `SUPABASE_SERVICE_ROLE_KEY` with a `VITE_` prefix.
3. **CSP Header:** Ensure `connect-src` in `src/server.ts` includes your production Supabase URL.
4. **Build & Serve:** Run `npm run build` in `ledgerly-web` and deploy the generated `.output/` Nitro bundle (`npx nitro deploy --prebuilt` or Node runtime `node .output/server/index.mjs`).

---

## 5. Feature Completion Checklist

- [x] Public SaaS marketing website (`/`) with responsive header, feature toggle, pricing tiers, FAQs, and footer
- [x] Authentication (`/auth`) with Email/Password, Google OAuth, Phone OTP (+977), Forgot Password, and Reset Password
- [x] Multi-tenant Business Onboarding, Business Switcher, and 1-click Sample Store Data Seeder
- [x] Business Dashboard (`/business`) with live DB KPIs (`Total Sales`, `Total Income`, `Total Purchases`, `Total Expenses`, `Net Profit`, Receivables/Payables, Cash/Bank), Monthly & Yearly charts, low-stock alerts, and recent activity
- [x] Sales & Invoices (`/sales`) with multi-line items, discounts, taxes, partial payments, printable PDF view with business branding/PAN, sales returns, and cancellations
- [x] Purchases & Returns (`/purchases`) with supplier bills, KPI summary, search/status filters, stock updates, and returns
- [x] Expenses (`/expenses`) with custom categories, date/category filters, account deductions, and inline receipt uploads
- [x] Parties / Khata (`/parties`) with customers, suppliers, edit party, opening balances, payment collection, printable statements, and honest reminder logging
- [x] Inventory (`/inventory`) with categories, product editing, SKU/barcode, pricing, low-stock alerts, adjustments, and movement history
- [x] Cash & Bank Accounts (`/business-accounts`) with direct inflows/outflows, transfers, and reconciliation
- [x] Reports & Analytics (`/reports`) covering all 9 reports with date presets, search, column sorting, CSV export across all tabs, and Print/PDF export
- [x] Staff & Role-Based Permissions (`/staff`) with Owner/Manager/Cashier/Accountant presets, custom role builder, staff removal, and activity audit logs
- [x] Documents & Attachments (`/documents`) backed by private Supabase Storage + signed URLs, category filtering, and deletion
- [x] Business Settings (`/business-settings`) for profile, logo URL, tax, currency, prefixes, fiscal year, negative-stock rule, and notification preferences
