# Phase 20 release gates

## Current production state

On 30 December 2026 (Nepal time), Vercel showed Phase 19 commit
`74811198` as a Preview deployment; production served an earlier build and
`/neon-review` reported that review was disabled. Production Neon Auth had
zero users and zero Google accounts, and the production database had no public
application tables. The production website origin was trusted and Google
was configured in Neon; this is not proof that OAuth completes.

Fresh source checks found five Supabase users, all with eligible verified Google identities; the review branch has only four mapped users and zero Google accounts. This is new source drift and blocks cutover.

The isolated migration review branch is not production. Never promote it blindly
or write managed authentication tables directly. Keep the existing Supabase
backend online, and do not enable financial access from the auth-only checkpoint.

## Stop exposing secret names to the browser

Vercel listed `VITE_GOOGLE_CLIENT_SECRET` in production and preview. Remove it
from both scopes and rotate the Google OAuth secret in Google Cloud, then update
Neon Auth's provider credentials securely. Do not copy the old secret into logs,
code, or a chat. The app uses only the public Google client ID. Phase 20 rejects
nonempty sensitive VITE-prefixed environment variables before builds. Rotate any
database owner credential previously shared outside a secure credential store.

## Auth-only deployment

After reviewing the stacked PRs, deploy the Phase 19+ code with the following
**production** configuration, not a preview's settings. Keep the existing production
Supabase environment until the migration is verified.

- `VITE_NEON_REVIEW_ENABLED=true`
- `VITE_NEON_REVIEW_MODE=auth-only`
- `NEON_AUTH_CANARY_PRODUCTION=true`
- `NEON_REVIEW_ORIGIN=https://pro-finance-map.vercel.app`
- `VITE_NEON_REVIEW_AUTH_URL` = exact production Neon Auth URL
- `NEON_REVIEW_COOKIE_SECRET` = new cryptographically random server-only secret
- Keep `VITE_NEON_REVIEW_DATA_URL` unset and `VITE_NEON_PILOT_ENABLED` unset/false
  **in production**. Separate preview settings remain scoped to preview.

Redeploy, visit `/neon-review` in production, complete Google account sign-in
using the actual test user, verify callback/session and sign-out. Do not grant
financial access yet.

## Identity and data gate

With read-only credentials supplied securely in the environment and each URL
using `sslmode=verify-full`, run from the repository root:

```sh
node tools/neon/plan-google-identity-mapping.mjs
node tools/neon/reconcile-source-counts.mjs
```

The first tool compares original Google subjects plus verified emails, checks
one-to-one mapping, rejects duplicate identities, unrelated existing target users,
unverified email, and missing accounts; only aggregate counts leave the process.
It does not create accounts or insert identity mappings. For additional login
methods, use a separately approved migration path; never map by email alone.
Run the reconciliation and production preflight during a controlled write freeze,
after applying and testing an approved schema/import on an isolated branch.
Compare final financial fingerprints, audit archives, balances, tenant isolation,
staff permissions, offline writes, invoices, VAT and authenticated workflows.
Production is not ready until every release gate passes. Preserve backups and
rollback plan, and do not delete Supabase data.

## UI

Phase 20 applies an original responsive workspace shell and shared table and
page-header updates. Stitch required Google sign-in, so these edits were made
directly in React rather than claiming to be generated with Stitch. Use fictional
sample data only when creating a Stitch design. Do not copy Karobar branding or
its proprietary UI.
