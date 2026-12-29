import { describe, expect, it } from "vitest";
import { buildSaleDocument, type SalePrintRecord } from "../sale-document";
const sale: SalePrintRecord = {
  id: "sale",
  business_id: "biz",
  invoice_number: "INV-1",
  sale_type: "invoice",
  status: "partial",
  issued_at: "2026-12-28T23:00:00Z",
  subtotal_minor: 10000,
  discount_minor: 0,
  tax_minor: 1300,
  total_minor: 11300,
  paid_minor: 5000,
  due_minor: 6300,
  due_date: null,
  notes: null,
  parties: { name: "Customer" },
  sales_items: [
    {
      id: "item",
      item_name: "<script>item</script>",
      quantity: 2,
      unit_price_minor: 5000,
      discount_minor: 0,
      tax_minor: 1300,
      line_total_minor: 11300,
    },
  ],
};
const business = { id: "biz", name: "Shop", address: null, phone: null, tax_id: "123" };
const settings = { currency: "NPR", tax_label: "VAT", invoice_footer_note: null };
describe("persisted sale document", () => {
  it("uses stored amounts, business identity and Nepal local date", () => {
    const d = buildSaleDocument(sale, business, settings);
    expect(d.date).toContain("29/12/2026");
    expect(d.status).toBe("PARTIAL");
    expect(d.totals[3][1]).toContain("113.00");
    expect(d.totals[5][1]).toContain("63.00");
    expect(d.items[0][0]).toBe("<script>item</script>"); // rendered as text, never HTML
  });
  it("marks quotations and reversal status and fails closed for another business", () => {
    expect(
      buildSaleDocument({ ...sale, sale_type: "quotation", status: "draft" }, business, settings)
        .status,
    ).toContain("NOT A TAX INVOICE");
    expect(buildSaleDocument({ ...sale, status: "cancelled" }, business, settings).status).toBe(
      "CANCELLED",
    );
    expect(() => buildSaleDocument(sale, { ...business, id: "other" }, settings)).toThrow(
      "current business",
    );
  });
  it("rejects missing items and unsafe amounts", () => {
    expect(() => buildSaleDocument({ ...sale, sales_items: [] }, business, settings)).toThrow(
      "unavailable",
    );
    expect(() =>
      buildSaleDocument({ ...sale, total_minor: Number.MAX_SAFE_INTEGER + 1 }, business, settings),
    ).toThrow("invalid amount");
  });
});
