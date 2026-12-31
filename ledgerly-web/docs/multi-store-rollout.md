# Multi-store architecture rollout — web first (2026-12-31)

## Phase 1: Neon readiness (BLOCKED on actual production)
Read-only connector inspection on 2026-12-31: production Auth schema exists but
contains zero Auth users. All 16 required business tables and six required RPCs
in production-preflight.sql are missing; identity mapping absent, public RLS
coverage not complete. Existing review branch has RLS and identity map, but lacks
business_write_requests, pos_sync_requests, vat_identity_snapshots and five RPCs.
These are release blockers, not a reason to relax the gate or delete Supabase.
No production or review data changed. Keep the live Supabase provider while
reconciling the existing source, backup, exact identity mapping and permissions.
Run `node tools/neon/verify-production-readiness.mjs` with verified TLS connection
and intended host, expected user count via NEON_PREFLIGHT_DATABASE_URL,
NEON_PREFLIGHT_EXPECTED_HOST and NEON_PREFLIGHT_EXPECTED_AUTH_USERS. Passing
only authorizes further verification: count equality is not identity matching.
Do not use owner credentials in browser/VITE variables. Reconcile all rows,
amounts, mappings, audit history, storage, real Google sessions and tenant
permissions before any provider cutover. Rotate previously disclosed credentials.

## Phase 2: Redis (optional configuration, no external resources created)
Set server-only UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, REDIS_NAMESPACE
(unique per provider and environment) in the web hosting environment.
Cache category metadata for 30 seconds only after live inventory permission
checks; financial data and stock stay authoritative. Keys hash the business
scope; cache failures/invalid data fall back to the DB. Category creation
invalidates the key; concurrent cache fill or out-of-band writes can return
short-lived stale category names. No anonymous or CDN caching of business data.
Configured Redis rate limiter fails closed on service errors for account/profile
mutations and the two idempotent posting endpoints. Without configuration the
existing local limiter remains, which is not distributed. Enable
REDIS_RATE_LIMIT_REQUIRED=true after confirming service connectivity. This is
not total API rate-limit coverage; add more endpoints based on threat model.

## Phase 3: durable recurring queue (isolated Neon review only)
Apply tools/neon/recurring-queue.sql to a disposable branch with canonical schema
and synthetic users, not to production. Queue keyed by rule and occurrence date;
row locks, bounded retries, atomic posting + schedule update + acknowledgement.
Only opt-in, due, unpaused, same-currency personal income/expenses supported.
FX, transfers and business recurring invoices require separate verified posting
logic. Month/year date arithmetic clamps at month end; agreed anchor semantics
are a later UX decision. A skipped or terminal-failed occurrence requires
operator review, never silently requeued. Missed due occurrences are caught up
one per rule per worker invocation; postings use current transaction timestamps.
Dedicated worker login must have only USAGE on khataflow_jobs and EXECUTE on
enqueue_due(integer)/process_one(); no direct table permissions. Use
tools/neon/recurring-worker.mjs only with explicit review config, exact intended
host and TLS verify-full. No worker service or cron installed; no external
notifications sent. Do not run concurrently with legacy manual recurring posting
before it is migrated to the same atomic contract.

## Phase 4: web offline
New opt-in encrypted recovery checkpoints persist in IndexedDB using atomic
compare-and-set. Existing legacy localStorage checkpoints remain readable;
ambiguous simultaneous checkpoints stop rather than overwrite. Pending records
still use scoped sessionStorage for the active tab; encrypted recovery requires
the user's passphrase and explicit restore. The existing eight-kind workspace
sync uses server-validated idempotency and rechecks permission/stock/period.
This is not full autonomous offline operation: no financial snapshots cached,
no automatic posting after tab closure, no Android changes. Browser storage can
be cleared or evicted; export encrypted recovery files for important drafts.

## Phase 5: verification
Local unit tests, canonical migration parity, isolated business and review
schema tests, queue/worker and readiness checks, lint, typecheck and build.
CI public browser auth tests now wait for hydration; full authenticated hosted
workflows, visual breakpoints, live Redis/worker integration and production
migration remain explicit gates. No deploy or merge performed.

### Identity and offline acknowledgement gate

The readiness check now requires a one-to-one verified Google subject **and**
email match against the staged source identity manifest, not merely a matching
user count. A missing manifest, extra target account, unverified email, or
unmatched subject blocks readiness. This is still not a substitute for
authenticated business acceptance testing or row reconciliation.

The POS and seven business-write pending slots retain their exact stored draft
until a valid UUID acknowledgement arrives. A changed/cleared slot is never
deleted by a late acknowledgement; check the posted ledger before retrying.
Offline drafts are still session-scoped, with explicit encrypted recovery;
this is not a fully autonomous offline-first ledger.

The recurring worker is still disabled by default. Synthetic database tests
exercise terminal failure after five unsuccessful attempts without posting
money or advancing the schedule. Do not enable the production schedule until
live identity, financial reconciliation and operator review are complete.
