# Phase 21 migration checkpoint

## Vercel configuration

Saved the following in **Production only**, retaining the existing Supabase
configuration and branch-specific Preview configuration:

- VITE_NEON_REVIEW_ENABLED=true
- VITE_NEON_REVIEW_MODE=auth-only
- NEON_AUTH_CANARY_PRODUCTION=true
- NEON_REVIEW_ORIGIN=https://pro-finance-map.vercel.app
- VITE_NEON_REVIEW_AUTH_URL=the production branch Auth endpoint
- NEON_REVIEW_COOKIE_SECRET=new random server-only write-only secret

Removed the unused VITE_GOOGLE_CLIENT_SECRET from both Production and Preview
with owner approval. Vercel confirmed deletion; no secret was revealed.
The Google Cloud credential itself was not rotated. Rotate it in coordination
with both providers, then update Neon Auth and any existing Supabase Google
provider that uses that credential. Rotate the previously shared database password.

These changes require a new deployment of Phase 19 or newer. Do not redeploy
an older code version expecting the new checkpoint to work. The user controls
production deployment. Keep VITE_NEON_REVIEW_DATA_URL unset and the pilot off
in Production. Do not promote the stacked review PRs until release gates pass.

## Identity inventory

Source: five verified Google identities, unique subjects and normalized emails.
Staged SHA-256 identity manifest in both review and production branches; verified
production has five manifest rows, zero real Auth users, and no client access.
No managed auth row was changed, no authentication account was fabricated.

The private status query reports aggregate matched/pending counts; all five
users must sign in via the correct Google OAuth application. A provider's
configuration alone is not evidence of a completed login.

## Source record inventory

A consistent read of 31 public tables found 414 rows in seven nonempty relations:
accounts 1, categories 115, currencies 11, merchants 6, profiles 5,
transactions 16, audit_logs 260. 24 other tables empty.

The previous review branch matches accounts, currencies, merchants and
transactions by exact financial row fingerprints, but categories (92 vs 115)
and profiles (4 vs 5) have drifted. A new private staging schema on production
was verified closed to client roles. The transfer approval check blocked
user-owned rows; only an empty assets relation and 11 currency rows were staged.
The partial snapshot is not a valid full import.

An operator tool stages a new complete private snapshot from authenticated,
authorized PostgreSQL connections. It verifies exact TLS hostnames,
uses a repeatable-read read-only source and atomically writes the target
archive using parameters, with per-payload database SHA-256 constraints.
It never logs raw rows, URLs, identities or hashes. Use only with approval for
the actual data transfer and secure environment credentials:

```sh
node tools/neon/stage-private-source-snapshot.mjs --apply
```

Required environment names: SOURCE_DATABASE_URL, TARGET_DATABASE_URL,
EXPECTED_SOURCE_HOST, EXPECTED_TARGET_HOST. Both URLs require sslmode=verify-full.
Do not put credentials in source control. Run during the controlled migration
window, and verify all counts, identity mappings and balance reconciliation.
This snapshot is not an import into public financial tables, does not create
managed Auth users, and does not change the live app's backend.

## Remaining release blockers

- Correct production build and real Google callback, session restoration and sign-out.
- Complete private financial snapshot and verified one-to-one Auth mapping.
- Apply/test approved native schema and transform application records, including
  audit archives, then reconcile balances with a write freeze and rollback plan.
- Authenticated role-based web/mobile workflow, offline PWA, VAT, storage and
  security tests against isolated target; do not delete Supabase.
- Google Stitch requires account sign-in; no design generation claimed in this phase.

Local: 143 web unit tests, lint zero errors (226 warnings), TypeScript,
production build, 26 migration parity, business and Neon test suites, offline and
reminder tests, identity and snapshot tests, root/web dependency audit zero
reported vulnerabilities. Live authenticated flows and visual verification
remain untested.
