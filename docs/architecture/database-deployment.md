# Remote Database Deployment & Migration Safety Protocol

## 1. Architectural Architecture Overview

```
                      +-----------------------------+
                      |   Remote Supabase Project   |
                      |   (Managed PostgreSQL DB)   |
                      +-----------------------------+
                                     ^
                                     | (Authorized Deployment CI Only)
                                     | supabase db push
                      +-----------------------------+
                      |   Web Deployment Pipeline   |
                      +-----------------------------+
                                     |
               +---------------------+---------------------+
               |                                           |
      (Reads Schema)                              (Reads Schema)
               |                                           |
               v                                           v
    +--------------------+                      +--------------------+
    |    ledgerly-web    |                      |  ledgerly-mobile   |
    | (TanStack Start)   |                      |   (Expo SDK 52)    |
    +--------------------+                      +--------------------+
    | local supabase/    |                      | local supabase/    |
    | - migrations/ (12) | <=== SYNCHRONIZED == | - migrations/ (12) |
    | - types.ts         |      (CI Verified)   | - types.ts         |
    | - config.toml      |                      | - config.toml      |
    +--------------------+                      +--------------------+
```

---

## 2. Fundamental Separation of Concerns

It is critical to distinguish between three separate layers:
1. **Local Migration & Schema Source**:
   - `ledgerly-web/supabase/migrations/`
   - `ledgerly-mobile/supabase/migrations/`
   These local directories allow each app to develop, mock, and test against local Supabase emulators independently while maintaining 100% schema parity.
2. **Remote Supabase Production Backend**:
   - Shared cloud PostgreSQL database hosting the live database schema, RLS policies, triggers, and storage buckets.
3. **Runtime Client Connections**:
   - `ledgerly-web`: connects via `VITE_SUPABASE_URL` / `SUPABASE_URL` with session cookie auth.
   - `ledgerly-mobile`: connects via `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` with Expo SecureStore session persistence.

---

## 3. Remote Migration Ownership & Safety Rules

> [!CAUTION]
> **Single Migration Owner Principle:**
> Both applications MUST NOT independently run `supabase db push` against the production database during CI or deployments. Dual uncoordinated migration pipelines risk concurrency deadlocks, duplicated migration attempts, or race conditions.

### 3.1 Migration Deployment Protocol
- **Authorized Migration Deployer**: The web production CI/CD deployment pipeline (or designated repository release workflow) is the sole pipeline authorized to apply migrations to the remote production Supabase instance.
- **Pre-Deployment Gate**: Before applying migrations, CI runs `tools/verify-supabase-sync.mjs`. If web and mobile migrations are not in 100% byte-for-byte parity, the deployment fails immediately.
- **Atomic Application**: Migrations are applied in strictly chronological order using `supabase db push`.

### 3.2 Mobile Release Protocol
- The mobile build pipeline (EAS Build) does NOT push database migrations.
- Mobile builds bundle application-local code, assets, and local generated types, connecting directly to the remote Supabase API via HTTPS/WSS.

---

## 4. Local Development Workflows

Both applications can run local Supabase emulator stacks independently:

### 4.1 Running Web Locally with Supabase CLI
```bash
cd ledgerly-web
supabase start
npm run db:status
npm run dev
```

### 4.2 Running Mobile Locally with Supabase CLI
```bash
cd ledgerly-mobile
supabase start
npm run db:status
npm run start
```

### 4.3 Regenerating Database Types
When schema changes occur:
```bash
# In ledgerly-web
npm run db:types

# In ledgerly-mobile
npm run db:types
```

---

## 5. Disaster Recovery & Emergency Rollback

In the event of an emergency or schema migration incident:
1. Refer to `supabase/migrations/rollback_plan.sql` for key rotation and transaction rollback strategies.
2. Ensure any compensating migration is committed to both `ledgerly-web/supabase/migrations/` and `ledgerly-mobile/supabase/migrations/` simultaneously.
3. Execute `npm run verify:sync` before triggering emergency deployment.
