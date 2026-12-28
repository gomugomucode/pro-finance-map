# Web business workflows — December 28, 2026

## Benchmark

Karobar's [official website](https://www.karobarapp.com/en-us), [accounting overview](https://www.karobarapp.com/en-us/accounting-and-inventory-app) and [app listing](https://play.google.com/store/apps/details?id=com.bytecaretech.merokarobar) publicly describe transaction recording, party ledgers, stock, reporting, printable invoices, bill attachments, reminders, multi-staff access, multi-business support and desktop/mobile synchronization. These are functional reference points, not an interface or brand design to reproduce.

## Repository audit

The existing web app is React 19 / TanStack Start / TypeScript / Tailwind, with Supabase business server functions and RLS migrations. The separate mobile app and its database contract must remain synchronized. The merged business-platform branch already contains sales, purchase, inventory, party, expense, cash/bank, report, staff, document and settings pages. The Neon-only workspace is a separate, narrower ledger implementation; it does not supply the Supabase business RPCs.

## This increment

- Add dashboard quick actions and direct, shareable create-form links for invoices, purchases, expenses, parties and products using validated route search.
- Make header and command palette creation actions use the same workflow and permission rules. The page shell also hides unauthorized create buttons.
- Keep the active business selection synchronized across components; remount route contents when the active workspace changes to avoid reusing a draft from another workspace.
- Show explicit unsupported/error states instead of calling Supabase business modules from Neon-only sessions.
- Replace the duplicate income KPI with current cash and bank balance. Do not label sales minus all purchases and expenses as accounting profit; retain the existing actual P&L KPI.
- Keep database schema, migrations, RPCs and mobile code unchanged.

## Next implementation priorities

1. Configure a disposable Supabase test workspace and exercise owner, manager, accountant and cashier flows including invoices, returns, payments, stock and tenant isolation. Do not use production data for these tests.
2. Decide on the long-term backend: retain the unified Supabase accounting contract or explicitly migrate its schema, RPC invariants and authorization to Neon. Do not mix incompatible datasets.
3. Review report date ranges, authorization and metric definitions across server responses; ensure reporting and export reflect actual transaction data.
4. Extend POS/barcode workflows with scanner-friendly input, keyboard checkout and print formats; then add imports, receipt attachments, reminders and Nepali localization and fiscal dates.
5. Verify desktop/mobile synchronization before releasing to production.

The website work uses the existing original KhataFlow interface and accounting code; no Karobar artwork, code or proprietary screens are included.
