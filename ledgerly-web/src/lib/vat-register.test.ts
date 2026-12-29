import { expect, it } from "vitest";
import { vatRegister, vatMonthlyReview } from "./vat-register";
const base = {
  id: "sale",
  status: "paid",
  total_minor: 11300,
  tax_minor: 1300,
  party_id: "party",
  parties: { name: "Fixture" },
  invoice_number: "INV-1",
  issued_at: "2026-12-29T18:15:00Z",
  sale_type: "invoice",
};
it("uses Nepal local date and preserves recorded tax without inferring a taxable base", () => {
  const [row] = vatRegister([base], [], [{ id: "party", tax_number: "123456789" }]);
  expect(row).toMatchObject({
    ad: "2026-12-30",
    total: 11300,
    tax: 1300,
    net: 10000,
    taxId: "123456789",
    review: "Historical identity unavailable (current record only)",
  });
  expect(row.bs).toContain("BS");
});
it("keeps reversals and flags unclassified zero taxes and missing tax IDs, excluding quotes", () => {
  const rows = vatRegister(
    [{ ...base, sale_type: "quotation" }],
    [{ ...base, status: "returned", tax_minor: 0, billed_at: base.issued_at }],
    [],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].review).toContain("Reversal");
  expect(rows[0].review).toContain("classification unknown");
  expect(rows[0].review).toContain("PAN/VAT unavailable");
});
it("fails closed on corrupt or unsafe monetary values", () => {
  for (const total_minor of [null, "", -1, 1.2, Number.MAX_SAFE_INTEGER + 1, 0])
    expect(() => vatRegister([{ ...base, total_minor }], [], [])).toThrow();
});

it("groups Nepal BS months, excludes reversals from amounts and keeps review counts", () => {
  const rows = vatRegister(
    [base, { ...base, id: "returned", status: "returned" }],
    [{ ...base, id: "purchase", billed_at: base.issued_at, tax_minor: 0 }],
    [],
  );
  const [month] = vatMonthlyReview(rows);
  expect(month.period).toMatch(/^\d{4}-\d{2} BS$/);
  expect(month).toMatchObject({
    sales: 11300,
    salesTax: 1300,
    purchases: 11300,
    purchaseTax: 0,
    activeCount: 2,
    excludedCount: 1,
    reviewCount: 3,
  });
});
it("labels dates outside BS coverage rather than guessing a month", () => {
  const [month] = vatMonthlyReview(
    vatRegister([{ ...base, issued_at: "2024-01-01T00:00:00Z" }], [], []),
  );
  expect(month.period).toBe("2024-01 AD (BS unavailable)");
});

it("uses posting identity even after the master record changes, without inventing absent PAN", () => {
  const [row] = vatRegister(
    [base],
    [],
    [{ id: "party", tax_number: "new" }],
    [{ id: "sale", document_kind: "sale", party_name: "Original", tax_id: "old" }],
  );
  expect(row).toMatchObject({
    taxId: "old",
    party: "Original",
    identitySource: "At posting",
    review: "",
  });
  const [missing] = vatRegister(
    [base],
    [],
    [{ id: "party", tax_number: "new" }],
    [{ id: "sale", document_kind: "sale", party_name: null, tax_id: null }],
  );
  expect(missing.taxId).toBe("");
  expect(missing.review).toContain("PAN/VAT unavailable");
});
