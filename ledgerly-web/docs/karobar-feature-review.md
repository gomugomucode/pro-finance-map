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
