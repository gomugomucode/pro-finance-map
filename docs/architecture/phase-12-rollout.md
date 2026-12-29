# Phase 12 staging and release gates

This branch does not switch production providers. Preserve the existing Supabase web path until native Neon read/write, storage, auth, migration reconciliation and rollback have been exercised.

## Native Neon business pilot
The isolated review schema remains deny-by-default. Apply tools/neon/review-business-pilot.sql **only on a disposable synthetic-data review branch**, after canonical schema compilation, reviewed identity mappings, review-oauth.sql, review-business-access.sql and review-staff-invites.sql. Never enable real migrated workspaces in the pilot allowlist. A database administrator may insert a synthetic fixture business ID into the private allowlist for testing. With no rows, no pilot workspace is accessible. The only new explicitly granted RPCs list permitted test workspaces, return a limited sales summary and route POS/purchase/expense posting to the existing canonical idempotent RPCs. Every RPC verifies the mapped Google subject, verified email, pilot allowlist and business access; posting rechecks canonical permissions. No base table grants. The native review UI displays only the summary; posting wrappers are integration-test transport, not connected to the main business UI. Do not grant direct posting/table privileges to clients.

Set VITE_NEON_PILOT_ENABLED=true only in an authorized preview alongside the existing review variables and exact preview origin; leave it off in production. Use a test Google account with a reconciled original Google subject. Verify login, session reload, logout, all role denials, real API responses and revoke access on disabling staff. Production requires your own Google OAuth credentials (Neon shared credentials are for development), callback at the branch Auth base URL + /callback/google, exact production trusted domain, disable localhost, custom SMTP, and fresh account mapping verification. See https://neon.com/docs/auth/guides/setup-oauth and https://neon.com/docs/auth/production-checklist. Do not commit secrets or use wildcard vercel.app origins.

## Offline installable shell
Manifest and same-origin service worker cache only fixed public assets. Navigation is network-first with a generic offline fallback; API, OAuth, shared statements, private queries, writes and authenticated HTML are never cached. The fallback does not expose balances or record content, and warns if this tab has Phase 10/11 pending data. Existing POS/purchase/expense queues keep the exact request ID in sessionStorage; they still require the original tab and explicit authenticated sync after reconnecting. This is not full cold-start authenticated CRUD, background sync, or a durable cross-tab encrypted data store. Do not cache private SSR pages or tokens. Test installation/reload on physical devices before broad rollout.

## BS reporting
The report screen accepts BS dates (including Devanagari numerals) and converts to AD for existing Nepal-local day queries. Supported civil dates are 2082-01-01–2083-12-30 inclusive. Fiscal presets use Shrawan 1 and today's Nepal date or the preceding completed year, rejecting unsupported dates. Cross-checked published calendar tables:
- https://englishnepalidate.com/calendar/2082/ and https://nepalicalendar.synexissoftech.com/nepali-calendar-2082/
- https://englishnepalidate.com/calendar/2083/ and https://www.sundargautam.com.np/tools/nepali-date-converter/
- Government FY year correspondence: https://hmis.gov.np/media/79/Health-Factsheet-2026-Web.pdf
Some online sources disagree on month lengths. This bounded civil conversion is not an official Panchang certification. Confirm with an authoritative published calendar before compliance use. Do not extrapolate 2084 or other years. Posting locks remain UTC and are not changed by reporting dates. Document tax summary is not a statutory VAT return or tax eligibility determination.

## Local test commands
npm run test:business; npm run test:sync; node tools/neon/test-review-schema.mjs; node tests/web/offline-worker.test.mjs; node tools/reminders/worker.test.mjs.
In ledgerly-web: npm run test; npx tsc --noEmit; npm run build; npm audit --omit=dev.
No live production deployment or real SMS/WhatsApp dispatch is included.
