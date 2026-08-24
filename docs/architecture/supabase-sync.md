# Supabase Database Synchronization & Architecture Guide

## 1. Overview & Architecture

The Ledgerly ecosystem comprises two client applications sharing a single PostgreSQL backend contract:
- **`ledgerly-web`**: Web application built with TanStack Start & React 19.
- **`ledgerly-mobile`**: Mobile application built with Expo SDK 52 & React Native.

To ensure **total project self-containment** without compromising the **single logical database contract**, each application houses its own local `supabase/` folder, backed by automated CI drift verification.

```
                         Remote Supabase Instance
                                    │
                  ┌─────────────────┴─────────────────┐
                  │                                   │
             ledgerly-web                       ledgerly-mobile
                  │                                   │
            local supabase/                     local supabase/
            ├── config.toml                     ├── config.toml
            ├── migrations/ (12) <─ SYNCHRONIZED ─> ├── migrations/ (12)
            ├── seed.sql                        ├── seed.sql
            └── types.ts                        └── types.ts
                  │                                   │
             Web Client                          Mobile Client
```

---

## 2. Directory Layouts

### 2.1 Web Local Database Directory (`ledgerly-web/supabase/`)
- `config.toml`: Supabase CLI configuration for local development.
- `migrations/`: 12 canonical SQL migration files matching remote PostgreSQL schema.
- `seed.sql`: Idempotent seed data for local testing.
- `types.ts`: TypeScript definitions generated from the Supabase database schema.

### 2.2 Mobile Local Database Directory (`ledgerly-mobile/supabase/`)
- `config.toml`: Supabase CLI configuration for local development.
- `migrations/`: 12 canonical SQL migration files identical to web.
- `seed.sql`: Idempotent seed data for local testing.
- `types.ts`: TypeScript definitions generated from the Supabase database schema.

---

## 3. Zero Parent Dependency / EAS Isolation

Previously, `ledgerly-mobile` imported types from `../../ledgerly-web/src/integrations/supabase/types` and FX logic from `../../ledgerly-web/src/lib/fx-engine`.

### Resolved Architecture:
- `ledgerly-mobile/lib/database.types.ts` imports locally from `../supabase/types`.
- `ledgerly-mobile/lib/fx.ts` contains self-contained FX conversion algorithms with zero cross-project imports.
- `ledgerly-mobile` can be built standalone on EAS Build or local machines without access to `ledgerly-web` or monorepo parent folders.

---

## 4. Migration Parity Verification Tooling

### 4.1 CLI Verifier (`tools/verify-supabase-sync.mjs`)
Verifies:
1. Exact same migration file count.
2. Exact same timestamps and filenames in chronological order.
3. Exact byte-for-byte SHA-256 content parity (normalizing CRLF/LF line endings).

```bash
# Run from repository root
node tools/verify-supabase-sync.mjs

# Or via npm script
npm run verify:sync
```

### 4.2 Automated Drift Test Suite (`tests/database/supabase-sync.test.mjs`)
Automated tests covering all 5 drift conditions:
- Identical migrations (PASS)
- Missing mobile migration (FAIL)
- Missing web migration (FAIL)
- Modified SQL content (FAIL)
- Timestamp/ordering mismatch (FAIL)

```bash
npm run test:sync
```

---

## 5. Package Scripts Reference

### `ledgerly-web/package.json`
| Script | Command | Purpose |
|---|---|---|
| `npm run db:status` | `supabase status` | Check local Supabase container status |
| `npm run db:pull` | `supabase db pull` | Pull remote schema diff into local migrations |
| `npm run db:push` | `supabase db push` | Apply local migrations to database |
| `npm run db:reset` | `supabase db reset` | Reset local database and reapply migrations |
| `npm run db:types` | `supabase gen types ...` | Regenerate TypeScript database definitions |
| `npm run db:verify` | `node ../tools/verify-supabase-sync.mjs` | Verify migration parity against mobile |

### `ledgerly-mobile/package.json`
| Script | Command | Purpose |
|---|---|---|
| `npm run db:status` | `supabase status` | Check local Supabase container status |
| `npm run db:pull` | `supabase db pull` | Pull schema into local mobile migrations |
| `npm run db:push` | `supabase db push` | Apply local migrations to database |
| `npm run db:reset` | `supabase db reset` | Reset local mobile database |
| `npm run db:types` | `supabase gen types ...` | Regenerate local mobile TypeScript types |
| `npm run db:verify` | `node ../tools/verify-supabase-sync.mjs` | Verify migration parity against web |

---

## 6. Future Developer Workflow: Adding a Migration Safely

When introducing a database change:

1. **Create the Migration in Web**:
   ```bash
   cd ledgerly-web
   npx supabase migration new <feature_name>
   ```
   Author the SQL statements, RLS policies, indexes, and triggers in `ledgerly-web/supabase/migrations/<timestamp>_<feature_name>.sql`.

2. **Copy / Synchronize to Mobile**:
   Copy the exact new SQL migration file into `ledgerly-mobile/supabase/migrations/`.

3. **Verify Synchronization**:
   ```bash
   npm run verify:sync
   ```
   Ensure the output reports `🟢 PASS`.

4. **Regenerate Types in Both Projects**:
   ```bash
   cd ledgerly-web && npm run db:types
   cd ../ledgerly-mobile && npm run db:types
   ```

5. **Run Test Suites**:
   ```bash
   # Web tests
   cd ledgerly-web && npm test && npx tsc --noEmit
   # Mobile tests
   cd ../ledgerly-mobile && npm test && npm run type-check
   # Monorepo drift test
   cd .. && npm run test:sync
   ```

6. **Deploy via Single Migration Owner**:
   Submit a PR. The `database-sync-ci` GitHub Action validates parity. Once merged to `main`, the web CI deployment pipeline pushes the migration to remote Supabase.
