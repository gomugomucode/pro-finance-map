# KhataFlow Business Management Platform — Technical & Deployment Guide

This guide covers the Karobar-inspired Business Management Platform built on top of `ledgerly-web` (**TanStack Start + React 19 + Supabase PostgreSQL/RLS**).

## 1. Architecture Summary

- **Frontend:** TanStack Start, TanStack Router, TanStack Query v5, React 19, Tailwind CSS v4, Radix UI, Recharts, Zod.
- **Backend RPCs:** `ledgerly-web/src/functions/business.ts` (authenticated via `requireSupabaseAuth` middleware).
- **Accounting Engine:** `ledgerly-web/src/lib/business-accounting.ts` (integer minor-unit math, invoice taxes/discounts, party running balances, P&L, inventory valuation, NPR formatting).
- **Database & Multi-Tenant Security:** `ledgerly-web/supabase/migrations/20260727000000_business_platform_v7.sql` (25 normalized tables, RLS helper functions `is_business_member` and `has_business_permission`, and atomic SQL RPC functions `create_business_with_defaults`, `record_business_sale`, `record_sale_return`, `record_business_purchase`, `record_party_payment`, `record_account_transfer`).

## 2. Installation & Database Setup

```bash
cd ledgerly-web
npm install
cp .env.example .env
# Populate VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SERVICE_ROLE_KEY
```

Apply the Supabase migrations (including `20260727000000_business_platform_v7.sql`):

```bash
npx supabase db push
```

## 3. Running Locally & Verifying

```bash
cd ledgerly-web
npm run dev      # Start Vite + TanStack Start dev server
npm run test     # Run Vitest unit & accounting test suite
npm run build    # Build SSR + client production bundle
```

## 4. Deployment Notes

1. Deploy `ledgerly-web` to your Node/Nitro-compatible host (Vercel, Cloudflare/Node, Docker) with all Supabase environment variables configured server-side.
2. Ensure Supabase Storage bucket `receipts` exists (created by prior migrations) and `20260727000000_business_platform_v7.sql` has been applied to your production Supabase database.
3. External notification gateways (`SMTP_HOST`, `SMS_API_KEY`, `WHATSAPP_API_TOKEN`) are optional; when unset, reminder dispatches honestly record `delivery_status = 'not_configured'` instead of faking delivery.

## 5. Feature Completion Checklist

- [x] Public SaaS marketing website (`/`) with responsive header, feature toggle, pricing tiers, FAQs, and footer
- [x] Authentication (`/auth`) with Email/Password, Google OAuth, Phone OTP (+977), Forgot Password, and Reset Password
- [x] Multi-tenant Business Onboarding, Business Switcher, and 1-click Sample Store Data Seeder
- [x] Business Dashboard (`/business`) with live DB KPIs, charts, low-stock alerts, and recent activity
- [x] Sales & Invoices (`/sales`) with multi-line items, discounts, taxes, partial payments, printable PDF view, and sales returns
- [x] Purchases & Returns (`/purchases`) with supplier bills, stock updates, and returns
- [x] Expenses (`/expenses`) with categories, date/category filters, and account deductions
- [x] Parties / Khata (`/parties`) with customers, suppliers, opening balances, payment collection, printable statements, and honest reminder logging
- [x] Inventory (`/inventory`) with SKU/barcode, pricing, low-stock alerts, adjustments, and movement history
- [x] Cash & Bank Accounts (`/business-accounts`) with transfers and reconciliation
- [x] Reports & Analytics (`/reports`) covering P&L, Sales, Purchases, Expenses, Inventory Valuation, Stock Movements, Customer/Supplier Balances, Cash Flow + CSV & Print/PDF export
- [x] Staff & Role-Based Permissions (`/staff`) with Owner/Manager/Cashier/Accountant roles and activity audit logs
- [x] Documents & Attachments (`/documents`) backed by private Supabase Storage + signed URLs
- [x] Business Settings (`/business-settings`) for profile, tax, currency, prefixes, fiscal year, and notification status
