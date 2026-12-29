# Phase 14 web release gates

## Read-only project inspection
2026-12-29: Neon project lingering-dust-76759302 default production branch br-steep-frog-br0t0j7y had managed auth, no public application tables, no business journal, shared Google credentials, localhost allowed and no trusted origins. Review branch br-green-king-br1rsxia had 56 public tables with RLS, no business write journal, and shared Google credentials. Neither branch was changed.

Use `tools/neon/production-preflight.sql` on a target branch to detect missing application schema, security and identity mapping prerequisites. This is necessary but insufficient: schema, data, identity, object storage, actual auth flows, and all routes must be reconciled independently. Do not apply the review pilot to production or give it blanket grants.

Neon production checklist: https://neon.com/docs/auth/production-checklist
Google OAuth: https://neon.com/docs/auth/guides/setup-oauth
Configure your own Google Web OAuth client and exact callback at the production Neon Auth base URL + /callback/google. Enter secrets directly in Neon, set approved deployment origin, disable localhost in production, and test sign-in/session/revocation with disposable accounts. Do not send secrets in chat or commit them.

## Offline
Stock adjustments, cash transfers, and manual cash postings share the existing idempotent journal; all use canonical server-side operations and server accounting date. Stock returns a queue confirmation ID rather than a movement ID. The other kinds return the canonical result. New records are pending in the current tab; recovery files are encrypted with user-supplied passphrase. No background sync or durable private data cache. Master record edits, reversals, staff and company settings remain online-only to avoid stale overwrites.

## VAT
The monthly review groups by verified BS month (AD fallback when unavailable), excludes reversed documents from aggregated totals, and includes review/exclusion counts. A selected date range may cover a partial month. The report uses recorded VAT; it never determines tax liability or deductible purchase tax. Classification, credit notes and historical tax identity are still required for statutory filing.

## Release
Apply the additive mirrored migration only after testing in the intended backend. Review and merge the code before deployment. No production configuration or cutover was performed.
