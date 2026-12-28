# Neon backend migration review — 2026-12-28

Scope: migrate an existing Supabase project to an isolated Neon review branch. No production database or production client switch. The pull request remains a draft/blocked release. Project identifiers and migration reconciliation results are kept outside source control.

## Review architecture

- Preserve an owner-only source archive and verify per-table checksums before typed imports. Maintain a private mapping of existing identity UUIDs to newly issued Neon Auth UUIDs; never transfer password hashes, provider tokens, active sessions, or private API keys. Users must verify identity with the supported provider before gaining access.
- Compile all canonical schema migrations for the review database. The compiler deliberately removes legacy Supabase storage policies and managed-auth triggers and disables client-facing table/RPC grants until security review. No production parity claim for removed capabilities. Database Auth uses the native Neon `auth.uid()` function; FK target is `neon_auth."user"`.
- Reconcile typed records against the archive after explicit user ID remapping. Keep orphan audit entries privately rather than inventing ownership. Restore triggers and verify account balances, references, table grants and RLS.
- The review Data API should expose only `public`, with no default or anonymous grants until policy tests pass. Provision private receipts storage separately and verify actual object authorization.

## Code and reproducibility

`tools/neon/compile-review-schema.mjs` transforms the existing migrations deterministically for the isolated review branch. `tools/neon/test-review-schema.mjs` checks all 56 tables and RLS against local PGlite. It is not an executable production deploy command. `tools/neon/test-review-reader.mjs` checks the mobile review transport. The source and destination contain real financial data; do not export data into the repository or log email addresses, account IDs or tokens.

Web `src/integrations/neon/review-client.ts` uses a pinned Neon SDK with a Supabase-compatible auth adapter, rejects wrong/cross-branch endpoints, and disables anonymous fallback. Mobile `lib/neon-review.ts` is a read-only Data API transport requiring a fresh Neon JWT supplied by a future native login flow. It is not native login or a complete replacement for current client. Neither adapter is selected by production code. The original Supabase integration and deployment configurations remain unchanged. `.env.example` review variables are off by default.

## Mandatory release gates (not complete)

1. Configure and verify real Google OAuth on staging with the migrated users (no automatic email verification or copying OAuth credentials). Confirm account linking cannot give access to another user's data. Establish a supported Expo native authentication/session renewal flow; mobile SDK web cookie behavior is not equivalent to native auth.
2. Add secure profile/bootstrap workflow for new users and audit personal-finance RLS, cross-tenant reference constraints, permission-specific business projections, RPC grants, document upload/download authorization (native S3 URLs must be issued only after ownership/permission checks), invitation lifecycle, and distributed rate limits. Do not expose blanket grants or legacy function routes.
3. Convert existing web browser and SSR/bearer middleware and server functions, including profile update, password/phone auth limitations, and storage calls; migrate mobile auth and storage and update offline sync. Keep a single provider per environment; no silent fallback. Test actual signed JWTs and RLS with each role, including negative tenant and unauthenticated access tests.
4. Re-read source immediately before a write freeze/cutover, reconcile all rows/amounts/ownership and retain a recoverable backup. Apply verified schema and import to production with an explicit rollout and rollback plan. Leave source alive until app verification succeeds. Never merge PR #2 until CI and live workflows pass.
