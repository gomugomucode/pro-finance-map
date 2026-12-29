# Phase 13 release gates (React web)
 
## Database and Google sign-in
- Existing Neon project: `lingering-dust-76759302`; production was not switched.
- Neon Auth uses shared Google OAuth, not a production-owned Google OAuth client. In Google Cloud configure a Web application OAuth client and the exact callback shown by the production Neon Auth branch (ending in `/callback/google`). Store its client secret only in the Neon Auth console; never in source or a VITE_ variable.
- Configure approved exact HTTPS deployment origins in Neon Auth trusted domains; remove localhost and obsolete preview origins from production. Verify real sign-in, sign-out, refresh, revoked access, and the verified Google subject mapping against each migrated identity. Do not link users by email alone.
- Review pilot RPCs intentionally require verified Google identity and explicit synthetic workspace allowlisting. Do not allowlist live workspaces. No broad table grants; native auth, data API, object storage and all module routing must be verified before cutover.
- Reconcile source/target row counts, financial balances and identity mappings at a consistent snapshot, retain rollback, freeze source writes during cutover, then validate live canary using a synthetic business. Do not dual-write or delete the source.
- Production app currently uses Supabase for core business operations. Native review is not the production transport; do not disable Supabase prior to complete integration and verification.
 
## Offline
Sales, quotations and party payments now join POS, purchases and expenses as idempotent, user/business-scoped tab pending records. Sync revalidates authorization, current period, stock and balances and uses the server posting timestamp. Encrypted recovery files preserve request IDs. Queues are not durable browser-wide background sync; an explicit retry and a loaded page are required. Catalog edits, cash transfers, returns, staff management and other mutations remain online-only. Do not cache authenticated financial data in the service worker.
 
## VAT
The VAT review register is a draft for reconciliation, not a statutory IRD filing. It shows recorded gross, tax and total less tax, dates in Nepal AD and supported BS, current party tax ID, document status, and review flags. Exempt/zero-rated/export/import classification, historical PAN snapshots, adjustments/credit notes and policy-driven input tax eligibility require additional data and accounting review before filing. It never computes net tax payable or assumes a zero rate is exempt.
 
## Deployment
Apply the mirrored additive migration once on the active database before deploying the app. Review the draft PR, CI results, all release gates and existing migration plan. The owner deploys; this change does not switch databases or change live credentials.
