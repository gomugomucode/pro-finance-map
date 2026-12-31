# KhataFlow — product reset: web first, Android second

## Goal and product research

Build a Nepal-focused small-business bookkeeping product in React, with the same
business data available in the Expo Android app. Karobar is a benchmark for
functionality and usability, not a source of code, trademarks or exact layouts.
Use KhataFlow's own interface, assets and terminology.

Public research:
- [Karobar website](https://www.karobarapp.com/en-us) — daily sales, purchases,
  expenses, inventory, parties, staff, accounting reports and desktop access.
- [Karobar Google Play listing](https://play.google.com/store/search?q=Karobar%20business%20accounting&c=apps)
  — invoice/quote creation and sharing, party ledger, stock, reports, multi-staff,
  accounts and mobile workflows.
- [Karobar official website](https://www.karobarapp.com/) — product and support reference.

Public marketing material establishes the user-facing capabilities, not Karobar's
private database schema, APIs, authentication implementation, or algorithmic rules.
Do not claim internal equivalence or verified feature parity from marketing pages.

## Repository audit (2026-12-30)

| Area | Web React/TanStack Start | Android Expo/React Native | Priority |
| --- | --- | --- | --- |
| Login and business selection | Supabase Auth, workspace context, create defaults RPC; existing Google OAuth path | Supabase session and business picker, native app lock | P0 end-to-end test on both |
| Daily billing | Sales route, invoices, quotes/conversion, POS, print | Read-only first 50 sales | P0 web; P1 Android |
| Purchase and inventory | Purchases, stock movement, product import, barcode tools | Read-only first 50 purchases/products | P0 web; P1 Android |
| Party credit and settlement | Party records, ledger, payment, aging, share | Read-only first 50 parties | P0 web; P1 Android |
| Expense and account operations | Expense and accounts routes, transfer | No equivalent business write UI | P0 web; P1 Android |
| Reports | P&L, inventory, VAT/BS helpers, exports | No equivalent business reports UI | P1 |
| Staff and permissions | Role routes, protected procedures, audit trails | Read access checks, no staff management UI | P0 authorization; P2 native admin |
| Offline | PWA/queue and recovery code; verify each mutation against retry/conflict matrix | Personal offline components; no full native business queue verified | P1 |
| Reminders | Notification/reminder code; external channel configuration/completion not proved | Business reminder UI not demonstrated | P2 |
| Multi-device consistency | Shared business schema/migration mirror and SQL procedures | Same backend, distinct native client | P0 contract; P1 E2E |
| Responsive / accessible UX | Existing shell and responsive components; browser/user testing needed | Native navigation; business view limited | P0 |

“Route exists” means implementation evidence, not that every workflow was
successfully tested on a deployed system. Native listing is explicitly read-only.
No claim of complete Karobar parity.

## UX direction

- Business identity and switcher in the shell, role-aware navigation; personal
  finance remains an optional separate workspace rather than the business home.
- Overview: business onboarding if empty; short setup steps and frequent actions
  for new businesses; current cash, receivables/payables and scoped period totals.
- Billing flow: customer/walk-in -> products or manual line -> quantity,
  price/discount/tax -> payment account/credit -> persisted invoice -> print/share.
  Quotation is not revenue; conversion creates the financial document.
- Purchases: supplier, cost and quantity, stock receipt, cash/credit settlement.
- Party detail: opening/current balance, timeline, receive/pay, statement,
  due date and reminder. Never require a party for a cash walk-in unnecessarily.
- Stock: fast search/barcode, units, opening stock, history, low-stock alerts.
- Desktop keyboard-friendly navigation, tables and inline dialogs; narrow
  displays use readable stacked forms and accessible controls. No horizontal
  overflow at 320–390px; larger tap targets; labels and focus visibility.
- Distinct KhataFlow visual system; use existing semantic color tokens, original
  typography and components, no copying Karobar screens or branding.

## Architecture and invariants

Web: React + TypeScript + TanStack Start/Router/Query. Android: Expo Router +
React Native + secure session storage. Database: retain the existing operational
Supabase PostgreSQL/Auth backend for this product milestone; no further data
migration without a separate verified cutover plan. Neon experiments must not
appear as end-user modules or change production implicitly.

One canonical versioned SQL schema, mirrored into both clients. Share a
documented RPC contract and test vectors for business ID, actor, role, amount
in integer minor units, product quantity, tax snapshot, dates and mutation
idempotency key. Use SQL transactions for inventory, ledger, account and audit
effects; validate inputs at the boundary and enforce tenant isolation at the
database. Never use privileged keys in web bundles or mobile binaries. Preserve
financial history with explicit reversals. Use authenticated HTTPS endpoints,
strict callback/trusted domain configuration, session expiry and role revocation.
No plaintext tokens, customer information or production credentials in commits.
Offline queues must be scoped by user and workspace, reconcile IDs once,
prevent replay duplicates and indicate pending/conflict states. Do not allow
stale authorization to post on reconnect. Keep accounting and VAT logic
separate from UI; validate tax/reporting requirements with authoritative Nepal
IRD sources before claiming compliance.

## Execution milestones and acceptance gates

1. **Web activation and trustworthy overview (this change).** First-business
   tasks based on real persisted records; role-aware route links; avoid
   silently substituting lifetime report figures; exclude non-posted documents;
   surface report/data errors. Tests for setup state and report semantics.
2. **Web trading journey.** Browser flow with isolated test workspace: Google
   sign-in -> create business -> product/party -> purchase -> invoice/POS ->
   payment -> return/cancellation -> reconciled inventory, party ledger and
   account balance. Quotation conversions and duplicate retries tested. Fix
   failing workflows before adding features.
3. **Web polish and reporting.** Audit every page at 320/390/768/1024/1440px,
   keyboard and screen reader labels; simplify invoice/POS forms; accurate
   Nepal fiscal periods and VAT review, exports/print, date scopes, pagination,
   historical corrections and performance. External compliance review.
4. **Sync and reliability.** Test each supported offline mutation, reconnect,
   duplicate delivery, conflict, logout, role revocation, tenant isolation;
   measure with realistic record volume. Audit dependencies/security advisories;
   no secret exposure, no public unrestricted financial reads.
5. **Android business build-out.** Replace read-only business tab with native
   workflows in order: workspace -> product/party -> purchase/sale/POS -> payments
   -> expenses/accounts -> reports. Use the same atomic RPCs, idempotency and
   permission contract. Validate on an Android emulator/device, including
   camera barcode, connectivity and Google redirect; not a separate database.
6. **Remaining parity.** Branded invoice templates/thermal printing, bulk import,
   reminder consent/opt-out and provider delivery tests, multi-staff workflow,
   accessibility/localization, recovery/export; prioritize after core workflow
   and Android data consistency. Validate feature matrix against public product
   documentation as it evolves.

Gate for each PR: compare to current main, targeted unit tests, type checking,
build, CI, security/tenant regression checks where affected, and actual UI
checks where authenticated test access exists. Record blocked checks rather
than declaring completion. User owns deployment; no production changes or
unrequested schema migration from this feature branch.

### Residual risks

Current dashboard and report pagination has a 20,000-row guard and reads pages
rather than a single snapshot. Move high-volume aggregation to permission-aware
SQL when needed, not silent truncation. Chart trends are six calendar-month
buckets, separate from the selected period summary; top product ranking covers
loaded invoices only. Returns, tax compliance, historical report completeness,
all staff roles, full offline parity and real-device Android remain release
gates.
