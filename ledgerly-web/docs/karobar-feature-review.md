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

## Phase 5: Accounting period controls (web)

- A new additive, default-open shared database migration adds a business-scoped posting cutoff and an append-only revision history. It is mirrored byte-for-byte to preserve the existing web/mobile database contract; there are no Android UI or client changes.
- Owners can lock through a completed Gregorian fiscal year in Business Settings, using UTC and the saved fiscal start month. A typed confirmation, reason and expected revision are required by the UI; the RPC independently enforces ownership, boundary, reason and revision. Reopening removes the cutoff and records a reason. No production periods are locked by deploying the schema.
- Database triggers reject backdated sales, purchase bills, expenses, payments, stock/account/party-ledger movements, edits or returns of closed financial records and edits of their line items. New-period settlement of an old invoice/bill is permitted only when its paid/due values change in line with an actual new payment through the transactional RPC. Unposted quotes can still convert to a current invoice. Active locks block changing fiscal month/currency or deleting the business.
- Reports display the actual posting cutoff, or show unavailable status if the migration has not been applied. This is not a statutory close, Bikram Sambat fiscal calendar, locked historical valuation or immutable balance-sheet snapshot. The existing reports still show current inventory and party balances; current settlement and business/party display metadata may change. Historical reversal via the existing return/cancel action is blocked rather than reclassifying old revenue; a current-period adjustment-document workflow remains future work.
- The shared guard uses row locks to serialize period changes against postings, and checks old/new dates. Direct state/event writes are denied by policies. Local database tests cover owner-only and cross-tenant checks, stale revisions, rejection/rollback of historical transactions, future settlement and quotation conversion, guarded settings and line items, and audited reopen. Live signed-in and concurrent PostgreSQL integration tests remain release gates. Apply this migration in the deployment environment before expecting the new controls to work.

## Phase 6: Private party statement links (web)

- Business owners can explicitly create 1-, 3-, or 7-day links from the customer/supplier ledger, copy them to a trusted recipient, see active links, and revoke them. The link contains a random 256-bit token in the URL fragment; the database stores only its SHA-256 digest. A digest alone cannot retrieve the statement. No messaging service automatically receives data.
- The public route submits the token by POST without browser credentials, uses the Supabase publishable key rather than an administrative key, and returns only the validated snapshot. The response uses no-store, no-referrer, and noindex headers. Invalid, expired, revoked and inaccessible statements return a generic error. Anyone holding the link can read until expiry or revocation; this cannot undo copies/screenshots or data already loaded by a recipient.
- The immutable snapshot includes business and party display names, currency, closing balance, dates, entry types and debit/credit amounts, not phone, email, address, references or private notes. Monetary values are strings at the database boundary so large balances retain exact minor-unit precision. Full statements beyond 500 entries are rejected rather than silently truncated; the existing private CSV export remains available. Up to ten live links per party are permitted. Revocation clears the snapshot, and expired records are purged on subsequent share creation for that party; scheduled retention cleanup remains a deployment task.
- The migration is mirrored in the mobile migration directory solely for shared schema parity; Android application code is unchanged. Database tests verify tenant and owner checks, anonymous access control, immutable snapshots, digest rejection, expiry and revocation. Local HTTP handler tests verify malformed inputs, bounded bodies, no-cache headers and data minimization. Apply the migration before trying the feature. Live authenticated preview and production configuration are not verified or changed by this code push.

## Phase 7: Due dates and outstanding document aging (web)

- Sales, quotation, purchase and POS creation now expose the optional existing due date; quotation conversion preserves it. The API validates real Gregorian calendar dates, including leap days. Sales and purchase lists offer an overdue status filter and due-date details for desktop and mobile-width web layouts.
- Reports adds a separate current receivable/payable aging view. The database RPC checks authenticated `reports:view`, scopes both document types to the selected business, and returns a single consistent snapshot of open invoice/bill amounts, with no contact details or line-level cost data. Paid, returned, cancelled, draft and quotation documents are excluded. Balances are represented as strings and totaled with bigint, not floating-point money. Lists over 5,000 open documents fail explicitly rather than silently truncating.
- Aging is calculated by calendar date in Asia/Kathmandu: not overdue (including due today), 1–30, 31–60, 61–90, 91+ and no due date. Current balances aren't historical as-of financial statements; the report excludes unallocated party ledger receipts/opening balances, and links payments to the existing invoice/bill settlement workflow. Search, bucket filtering, refresh and filtered spreadsheet-safe CSV export are available. Print uses the browser’s current-page view; CSV exports all filtered rows.
- Existing invoices without agreed due dates remain undated; no dates or balances are inferred. There is no new editing of finalized documents or automatic collection/reminder service. The overdue lists use existing list queries and retain their existing pagination limits; the separate aging report rejects incomplete results.
- The additive database RPC migration is mirrored for schema parity only. Apply it to the target database for the report to work. No Android app changes or production deployment. Local tests cover date boundaries, exact sums, tenant and anonymous access, quote and closed document exclusions, and settlement refresh. Signed-in deployed browser testing remains a release gate.
