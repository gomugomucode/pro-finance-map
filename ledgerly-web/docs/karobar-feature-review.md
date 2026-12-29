# Business workflow review — Karobar vs Ledgerly

Public feature references: [Karobar](https://www.karobarapp.com/) and its publicly documented mobile app. The Ledgerly UI remains original; no external application code or assets are copied.

## Existing capabilities reused

Business dashboard, sales and quotation records, purchases, expenses, parties and ledgers, stock movements and thresholds, categories, reports, business settings, staff permissions and reminder logging.

## Added in this change

- Quick POS: keyboard barcode/SKU entry, searchable active products, cart, wholesale/retail pricing, product tax, paid/partial/credit checkout, matching financial accounts, current-stock validation. Uses the existing atomic sale function instead of parallel accounting records.
- POS catalog returns a limited business-scoped projection and checks sales, inventory and parties permissions. Catalog is limited to 1,000 rows per resource; large catalogs need server-side pagination and search.
- Inventory forms expose existing wholesale, MRP and tax fields.
- Code 128 printing from a saved barcode or SKU, with A4/60×40 mm print layouts and up to 100 copies. Browser print settings and physical scanner readability must be verified on target hardware.
- Business report and dashboard CSV exports escape spreadsheet formula prefixes; monetary line calculations use integer milli-quantities and half-up rounding.

## Remaining launch gates

- Authenticated preview walkthrough with representative owner/staff accounts and disposable data; device/thermal-printer testing.
- External SMS/WhatsApp delivery, shared ledger links, true spreadsheet import, fiscal year closing, and quotation conversion are not added in this change.
- POS records payments, but is not a payment gateway. The existing sale API lacks an explicit client idempotency token: uncertain submission errors require checking Sales before retrying.
- Neon review and production migration remain separate; no production data or configuration changes are included here.

## Phase 3 additions

- Quotation conversion preserves the quotation and links the invoice via the existing parent_sale_id. It locks the quotation, checks tenant and payment account, invokes the same posting RPC, closes the original without reversal, and returns the same invoice on retry. Collection controls are limited to actual invoices. A converted quotation displays its linked invoice number instead of looking like a cancelled sale.
- Fiscal-year reporting offers current and previous Gregorian periods based on the configured start month. Sales, purchases, expenses, stock movements and cash flow are date-filtered, paginated and fail closed rather than showing misleading zeros on query errors. Party and inventory balances are explicitly current balances. This is not a statutory fiscal close, immutable period lock, historical balance sheet, or Bikram Sambat fiscal calendar.
- Product CSV import has a template, local preview, strict columns and amounts, 200-row batch limit, required SKU, normalized in-file code uniqueness, server-side revalidation and a single atomic insert. Existing items are not overwritten; opening movements use the existing database trigger. CSV works in spreadsheet applications; native XLSX import is not implemented.
- Party statements can be exported as spreadsheet-safe CSV, with complete-ledger checks. Payment reminders offer copy and a user-opened WhatsApp draft using an explicit international number, not automatic delivery. No public ledger URLs or external financial data transfers occur automatically.

### Release blockers

- Statutory closing/irreversible period locking, native XLSX import, public ledger sharing with expiring authorization, and actual provider-driven SMS/WhatsApp delivery remain pending.
- Neon preview integration is isolated. Auth/session errors and identity checkpoint errors are distinguished, with explicit retry or fresh Google sign-in. Production still requires real signed-in validation, custom Google OAuth credentials, complete identity reconciliation, web/mobile provider conversion, storage and security validation.

## Phase 4: React web inventory and invoice documents

- Product import accepts native XLSX or CSV. Open the CSV template in a spreadsheet app, set SKU and barcode columns to Text, fill values and save as XLSX. Only the first sheet is read, at most 200 products. Formula cells, numeric identifiers, unsupported formats, excessive archive sizes and invalid amounts are rejected. The XLSX reader runs in a local, timed browser worker; only validated CSV is submitted to the existing atomic server import. User-confirmed preview includes stock and selling price. No server XLSX parser or Android dependency.
- POS checkout opens a receipt for the persisted sale ID, never a fabricated receipt from the unsaved cart. The same authenticated dialog is used from Sales. It fetches a narrow business- and sale-scoped projection, validates financial values, clearly identifies quotations and cancelled/returned documents, and provides A4 or 80 mm print layouts. Printer paper size and PDF output depend on the browser and hardware. Print content is built with text nodes, not user-controlled HTML. Sale history no longer projects line-level purchase cost (database column-level data access is a separate security review).
- Local tests include a real OOXML fixture, formula and identifier rejection, ZIP archive bounds and receipt rendering data validation. Authenticated browser end-to-end, scanner/thermal printer, device and deployed service verification remain release validation tasks. No provider change, migration or production deployment in this phase.
