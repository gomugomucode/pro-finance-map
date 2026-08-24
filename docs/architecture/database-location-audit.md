# Database Location & Architecture Audit

## 1. Executive Summary

This document performs an exhaustive audit of database files, migrations, configuration, generated types, dependencies, and imports across the Ledgerly repository (`ledgerly-web` and `ledgerly-mobile`).

Prior to this migration:
- **`ledgerly-web`** maintained the primary set of 12 migration files in `ledgerly-web/supabase/migrations/` and generated types in `ledgerly-web/src/integrations/supabase/types.ts`.
- **`ledgerly-mobile`** had no local `supabase/` folder, directly depended on `../../ledgerly-web/src/integrations/supabase/types` via relative imports in `ledgerly-mobile/lib/database.types.ts`, and depended on `../../ledgerly-web/src/lib/fx-engine` in `ledgerly-mobile/lib/fx.ts`.
- **`root/supabase/`** contained only an auxiliary `migrations/rollback_plan.sql` (a disaster recovery guide) and legacy CLI temporary state, serving no active migration role.

---

## 2. Current File Structure & Inventory

### 2.1 Root Supabase Directory (`/supabase`)
- `/supabase/config.toml`: None (only legacy `.temp/`)
- `/supabase/migrations/rollback_plan.sql`: Disaster recovery / key rotation procedures and rollback syntax templates.
- **Role**: Auxiliary / legacy documentation. Not used as an active migration pipeline.

### 2.2 Web Supabase Directory (`/ledgerly-web/supabase`)
- `/ledgerly-web/supabase/config.toml`: `project_id = "yrlyivhncvoyqawnmmie"`
- `/ledgerly-web/supabase/migrations/` (12 files):
  1. `20260714212340_6ba4e9cb-580d-40f5-9773-945bc697031a.sql`
  2. `20260714212406_aa8003fa-ea6a-42ee-8b0c-994b23afef0c.sql`
  3. `20260715033800_ledgerly_v2.sql`
  4. `20260715060000_ledgerly_v3.sql`
  5. `20260715070000_merchants_v4.sql`
  6. `20260715080000_import_center_v5.sql`
  7. `20260715090000_wealth_management_v6.sql`
  8. `20260724132412_new-migration.sql`
  9. `20260725000000_receipt_document_vault.sql`
  10. `20260726000000_sms_import_engine.sql`
  11. `20260726100000_storage_hardening.sql`
  12. `20260726110000_performance_indexing.sql`
- **Generated Types Location**: `ledgerly-web/src/integrations/supabase/types.ts`
- **Client Integration**: `ledgerly-web/src/integrations/supabase/client.ts` and `client.server.ts`

### 2.3 Mobile Directory (`/ledgerly-mobile`)
- `/ledgerly-mobile/supabase/`: Previously did not exist.
- **Client Integration**: `ledgerly-mobile/lib/supabase.ts` (connects via `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` to remote Supabase instance).
- **Dependencies on Web**:
  - `ledgerly-mobile/lib/database.types.ts`: `import type { Database } from "../../ledgerly-web/src/integrations/supabase/types";`
  - `ledgerly-mobile/lib/fx.ts`: `export * from "../../ledgerly-web/src/lib/fx-engine";`

---

## 3. Migration Inventory & Source of Truth

| # | Migration Timestamp & Name | Category | Status / Scope |
|---|---|---|---|
| 1 | `20260714212340_6ba4e9cb-580d-40f5-9773-945bc697031a.sql` | Core Schema | Initial enums, profiles, accounts, categories, transactions, budgets, recurring, savings, loans, triggers |
| 2 | `20260714212406_aa8003fa-ea6a-42ee-8b0c-994b23afef0c.sql` | Trigger Fix | `handle_new_user` user metadata fallback |
| 3 | `20260715033800_ledgerly_v2.sql` | V2 Features | Account frozen/favorite flags, tx reconciliation |
| 4 | `20260715060000_ledgerly_v3.sql` | V3 Features | Financial automation rules, tags, notifications |
| 5 | `20260715070000_merchants_v4.sql` | V4 Merchants | Merchant directory & auto-categorization |
| 6 | `20260715080000_import_center_v5.sql` | V5 Ingestion | Import batches and column mappings |
| 7 | `20260715090000_wealth_management_v6.sql` | V6 Wealth | Assets and liabilities tracking |
| 8 | `20260724132412_new-migration.sql` | Checkpoint | Checkpoint placeholder |
| 9 | `20260725000000_receipt_document_vault.sql` | V7 Vault | Document vault, receipt storage & OCR metadata |
| 10 | `20260726000000_sms_import_engine.sql` | V8 SMS | SMS import engine and parsing status |
| 11 | `20260726100000_storage_hardening.sql` | Storage RLS | Documents bucket security hardening |
| 12 | `20260726110000_performance_indexing.sql` | Optimization | Composite performance indexes |

**Canonical Source of Truth**: The 12 migration files above represent the canonical database history applied to the remote Supabase project.

---

## 4. Problem Analysis: Cross-Project Dependencies & Risks

1. **EAS / Standalone Build Fragility**:
   When EAS builds `ledgerly-mobile` or an engineer clones only the mobile repository, resolving `../../ledgerly-web` causes compilation failure.
2. **Missing Local Migration Parity**:
   Mobile developers had no local `supabase/` directory to run `supabase start` or test offline sync against local emulators.
3. **No CI Schema Drift Enforcement**:
   Without an automated parity checker, changes to one application's database assumptions could cause silent drift from the other.

---

## 5. Architectural Target

1. **Self-Contained Web**: `ledgerly-web/supabase/` contains `config.toml`, `migrations/`, `seed.sql`, and `types.ts`.
2. **Self-Contained Mobile**: `ledgerly-mobile/supabase/` contains `config.toml`, identical canonical `migrations/`, `seed.sql`, and `types.ts`.
3. **Decoupled Mobile Types**: `ledgerly-mobile/lib/database.types.ts` imports from local `../supabase/types`.
4. **Decoupled FX Engine**: `ledgerly-mobile/lib/fx.ts` contains self-contained FX logic with zero parent imports.
5. **Sync Verification**: `tools/verify-supabase-sync.mjs` verifies 100% migration parity in CI.
