# Phase 18 — Google OAuth provider-only checkpoint

The production Neon Auth configuration now reports the Google provider as standard
(custom client ID), not shared. This is a configuration check, NOT proof that Google
accepted the secret or that a callback succeeded. Production still has no public
application tables or authenticated accounts. Do not switch the application to Neon.

## Configure an isolated Vercel Preview
Use the existing project and the exact branch's Auth base URL:
- In Google Auth Platform > Audience, add the test account while the OAuth app is in testing.
- Verify the Google OAuth client's authorized redirect URI is that branch's auth base URL
  followed by `/callback/google`. Do not put the secret in Vercel public variables.
- Add the exact HTTPS preview origin to the **same branch** in Neon Auth trusted domains.
  Do not use a wildcard on vercel.app.
- Configure these environment variables for the specific Preview only:
  - `VITE_NEON_REVIEW_ENABLED=true`
  - `VITE_NEON_REVIEW_MODE=auth-only`
  - `VITE_NEON_REVIEW_AUTH_URL=<the selected branch Auth base URL>`
  - `NEON_REVIEW_ORIGIN=<exact preview HTTPS origin without trailing slash>`
  - `NEON_REVIEW_COOKIE_SECRET=<new random 32+ character secret, server only>`
  - `VITE_NEON_REVIEW_DATA_URL` unset; `VITE_NEON_PILOT_ENABLED` unset/false.
- Open `/neon-review`, click Continue with Google, use the approved test account,
  confirm the verified-email session, reload to confirm persistence, sign out, and reload again.
  A sign-in may create a managed Auth user on the target, so use a designated test account.
  If testing a production provider, this is not a financial cutover; reconcile identities
  before migrating records. Never copy managed Auth tables or reassign identities by email alone.

The SDK-backed proxy remains preview-only and exact-origin restricted. Auth-only mode
does not construct a Data API client, enables no cross-origin Data API CSP exception, blocks
the token minting route, and exposes only session check, Google social sign-in and sign-out.
It does not grant financial access or verify old account ownership. Migration mode remains
the existing identity/RPC checkpoint, requiring paired branch endpoints. Do not reuse a
preview cookie secret across modes or targets; use a fresh preview origin/session when switching.

## Remaining production gates
Register the exact final application domain, disable localhost for production after
testing, configure approved custom SMTP if using email, verify Google publishing/consent,
run actual provider callback and managed session tests, complete production-grade schema,
identity reconciliation, server integration, storage authorization, and authenticated
financial QA. No production database/auth config changed by this phase.
