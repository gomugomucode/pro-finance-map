# Multi-store architecture rollout — web first (2026-12-31)

## Phase 1: Neon readiness (BLOCKED on actual production)
Read-only connector inspection on 2026-12-31: production Auth schema exists but
contains zero Auth users. All 17 required business tables and six required RPCs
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


### Live Upstash rollout (2026-12-31)

Provisioned `khataflow` on the free tier, Singapore primary (`ap-southeast-1`).
The provider returned PONG, an exact synthetic SET/GET value, a positive 60-second
TTL, and sequential atomic rate counter values 1/2/3. No customer data was used.
The web checkout has a git-ignored local environment file. Direct HTTPS from
the development environment timed out; the deployed runtime still needs a
connectivity check. In Vercel, set **server-only**:
`UPSTASH_REDIS_REST_URL=https://precious-marten-223607.upstash.io`,
`UPSTASH_REDIS_REST_TOKEN` (copy from the Upstash console),
`REDIS_NAMESPACE` (distinct preview and production values), and initially
`REDIS_RATE_LIMIT_REQUIRED=false`. Set the required flag only after a successful
deployment smoke test and monitoring. Do not use VITE_ variables.

QStash free account is available; no schedule was created. The new
`POST /api/jobs/recurring` endpoint rejects unsigned, expired, tampered or
wrong-destination deliveries using the official Receiver SDK. It is disabled
unless explicitly configured for review. Configure the exact HTTPS preview
destination, current/next signing keys and a least-privilege
`khataflow_recurring_worker` PostgreSQL login with TLS verify-full and only the
private job function grants. Never use the database owner role. Supply exactly
`{"job":"recurring-v1"}` as the message body. A transaction advisory lock
serializes invocations; PostgreSQL owns occurrence deduplication. Limit each
delivery to ten jobs. Start scheduling only after review branch migration,
synthetic posting and deployed signed delivery verification. Financial
production activation is not authorized by these tests.

IndexedDB API tests use fake-indexeddb to exercise actual asynchronous
transactions and a concurrent compare-and-set, and restore all eight pending
write kinds with the same request IDs. This verifies the explicit encrypted
recovery path, not automatic full offline operation or a real browser reload.

Neon production still has zero target users, five staged source identities,
zero verified matches. No production schema or financial rows were changed.
