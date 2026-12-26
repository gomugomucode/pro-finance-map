# Ledgerly Business — first implementation slice

Reference: [Karobar public workflows](https://www.karobarapp.com/en-us) (sales, purchases, expenses, parties, inventory, staff, reports and mobile/desktop continuity). This implementation retains Ledgerly branding, existing personal routes and existing Supabase V7 business data. Neon is unchanged.

## Delivered
- Existing sales drawer accepts an exact SKU/barcode from a keyboard-wedge scanner or keyboard; it adds the matching inventory item, prevents ambiguous matches and checks available stock. The database still makes the authoritative stock decision.
- A new Business tab reads the current user's accessible businesses and exposes inventory, party balances, sales and purchases (up to 50 records each). It deliberately does not post transactions from mobile yet.
- The mirrored additive migration tightens sale, purchase, party payment and transfer RPC inputs and business ownership of referenced rows, rejects overpayment and prevents use of another business's custom role. Manual account movements now update the balance and append history atomically.
- Profit estimates use stored sale-line cost snapshots, exclude sales tax, and do not treat inventory purchases or manual cash deposits as profit. Unknown costs produce unavailable profit. Historical data and tax treatment still require accountant review.
- Personal offline queue serializes writes/replay, isolates new entries by signed-in user, generates UUIDs before the first online insert and preserves ordering after failure. Legacy unscoped queue is retained under its original key, not automatically replayed: it requires explicit ownership review and recovery. Storage capacity, true offline login/reads, multi-device conflict detection and business offline commands are not solved.

## Verification (local, no production access)
The SQL integration fixture creates a fresh in-memory PGlite database with synthetic auth users and applies V7 plus the new migration. It verifies sale and purchase stock, party balances, payments, cross-workspace guards and manual ledger movements. It is not a replacement for full Supabase RLS and migration-stack tests. To reproduce from repository root:

```sh
npm install --prefix /tmp/ledgerly-test-db --no-save @electric-sql/pglite@0.6.4
PGLITE_MODULE=/tmp/ledgerly-test-db/node_modules/@electric-sql/pglite/dist/index.js node tests/database/business-integrity.test.mjs
node tools/verify-supabase-sync.mjs
node tests/database/supabase-sync.test.mjs
```

## Release gates still required
1. Supabase sandbox test of all migrations, RLS and direct table write permissions, staff invitations/role grants, returns/cancellations, stock adjustments, invoice tax/discount allocation, rounding, pagination, and atomic personal transactions. The new migration has not been applied to any production environment. Apply schema before deploying dependent server code.
2. Resolve dependency audit findings (including critical advisories) without bypassing checks. Web and native integration and accessibility verification with synthetic authenticated accounts.
3. Finish business-native create/update, invoice PDFs/thermal printer and camera barcode scanning; existing invoice print is not equivalent to certified tax invoicing.
4. Implement durable SQLite business outbox with command-specific idempotency, version conflicts, permission revocation and error recovery; complete bilingual UI and verified BS/AD conversion and fiscal/tax rules.
5. Finish formal double-entry general ledger, historical costs, trial balance, balance sheet, taxes, reconciliation, and validated financial statements; external payment reminder providers need real delivery verification.

Do not merge or deploy until approved. No production data was modified.
