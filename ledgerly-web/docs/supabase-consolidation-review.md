# Supabase consolidation and release gates — December 28, 2026

## Intended backend contract

The active website uses Supabase Auth, PostgreSQL/RLS, RPC accounting and private receipts storage. Missing Supabase configuration fails closed at the authentication boundary; it never starts a different ledger in Neon. Legacy Neon UI routes redirect to the business dashboard; former Neon HTTP endpoints return 410. Neon integration source and database data are retained for controlled reconciliation, not silently deleted.

Set both browser and server variables in `ledgerly-web/.env.local` (or deployment settings) to the **same Supabase project**:
- VITE_SUPABASE_URL and SUPABASE_URL
- VITE_SUPABASE_PUBLISHABLE_KEY and SUPABASE_PUBLISHABLE_KEY
- SUPABASE_SERVICE_ROLE_KEY only where trusted server admin operations require it; never expose it with a VITE_ prefix.

The readiness endpoint reports configuration, not database connectivity. Supabase URL is included in CSP from the deployment configuration rather than a hard-coded project.

## Security and accounting changes

- Upgrade web dependency lockfile with npm audit fix; migrate Zod v3 -> v4 and adapt record schemas. Audit root and web dependencies, including dev dependencies.
- Verify explicit bearer identity independently of cookie session; remove claims-only fallback, align cookie name, reject external redirects and clear user cache on identity change.
- Add one identical additive migration to web and mobile (no applied migration rewritten). New atomic expense/stock/reversal RPCs reject cross-tenant references, validate permissions, reverse actual stock and cash postings, reject repeated reversal and do not return quotation stock.
- Posted invoice/purchase/payment/expense rows and movements cannot be edited directly by authenticated clients; master opening balance/stock inserts post matching movements; protected stock/balance updates require controlled transactional RPCs.
- Owner-only membership/role administration, no owner escalation, reject ownership reassignment through ordinary client updates. Receipt access is tenant- and permission-scoped.
- Preserve original data; no destructive reset, live schema push or production deploy.

## Verification

`npm ci` at repository root installs PGlite for the isolated tests.
`npm run test:business` runs the business platform, integrity and consolidation SQL against ephemeral PostgreSQL (PGlite) with minimal auth/storage fixtures and actual authenticated-role RLS. It exercises sale and purchase posting, partial/complete payment, multi-account refunds, quotation cancellation, expense, opening balance, stock adjustment, manual account entries, tenant boundaries, duplicate reversal and owner/cashier restrictions. This is not a hosted Supabase API or browser end-to-end test.

`npm run verify:sync` and `npm run test:sync` verify schema parity.
From ledgerly-web: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npm audit --audit-level=low`.

## Required before merge

1. Provision a disposable Supabase staging project, snapshot any existing production databases and receipts, apply migrations there, generate database types from the actual schema, and run signed-in browser/API workflow tests with owner, manager, cashier and accountant accounts.
2. Inspect existing Neon users, businesses, entries and files. Map verified owner identities and currencies to Supabase, reconcile all balances and statements, and copy attachments with checksums and idempotent import keys. Neon entries do not contain full invoice lines, tax, product and account information; never infer these or import aggregate totals as fabricated invoices. Quarantine ambiguous rows for owner approval. Only switch production after reconciliation.
3. Review existing data for inconsistent historic stock, ledger, payment and attachment records before applying constraints or reversal operations. Existing out-of-scope attachments are not automatically deleted; the path constraint is NOT VALID for historical rows.
4. Complete a security review of legacy read projections (particularly cost/margin columns), distributed rate limiting, staff invitation activation, sample-data seeding and all non-business modules. Audit results cover currently known package advisories, not a penetration-test certificate. Mobile app dependency/security upgrades are a separate phase; shared SQL changes must be tested on mobile before release.
5. Require green CI, staging authorization and reconciliation results. This branch is a draft until those gates have passed.
