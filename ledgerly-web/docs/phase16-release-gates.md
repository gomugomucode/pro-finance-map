# Phase 16 — review branch reconciliation and release gates

## Audit reconciliation (read-only)
The Supabase source contains 237 audit records: 126 for four current auth users, and 111 for two historical actors no longer present in auth.users. The review branch has 126 mapped application audit records and a private source archive of all 237 original records. SHA-256 fingerprints across original identity, document ID, entity, action, diff and timestamp matched for the active and historical source partitions. The application partition matched after reversing the verified migration map. The private archive had no schema or table access for authenticated/anonymous roles. Do not create synthetic auth users or reassign historical actors to unrelated accounts. No source/target data changed; preserve this private archive during production migration.

`tools/neon/reconcile-source-counts.mjs` now distinguishes exact archived history from missing rows using `reconcile-audit-history.mjs`. It fails closed on a mismatch or archive permissions and includes both raw count differences and unresolved differences. Run during a write freeze, using securely supplied SOURCE_DATABASE_URL and TARGET_DATABASE_URL with verified TLS; it does not prove all non-audit row equality or OAuth subject mapping.

## Production
Neon production lacks the public application schema and configured production OAuth. A safe release requires a consistent source snapshot, reconciled archive, validated identity mapping, full schema and native routing, private storage migration, rollback plan, and real authenticated canary. Configure owned Google OAuth credentials directly in Neon with exact Auth callback URL and approved application HTTPS origin. No production data, credential or deployment changes made.

## Offline
One-shot automatic reconnect replay is opt-in on the loaded workspace dashboard. It captures the exact reviewed slots and rejects changed or newly added records. The server rechecks identity, role, period, stock and balances. Replay stops on ambiguity; no hidden background posting or operation after closing the tab. Encrypted device checkpoint remains manual and passphrase protected. Master record edits, staff and reversals remain online-only.

## VAT
The recorded tax-rate report groups active sales and purchase line amounts by BS month and rate; document-level discounts are flagged separately, zero tax is unclassified, and paid purchase VAT is not automatically deductible. It is a reconciliation export, not an IRD return. Classification, historical tax metadata, credit note treatment and verified input credit rules still require accounting validation. Apply the mirrored additive migration to the chosen active backend before updating the web app.
