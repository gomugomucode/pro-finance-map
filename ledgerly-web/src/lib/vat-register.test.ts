import { expect, it } from "vitest";
import { vatRegister } from "./vat-register";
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
    review: "",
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
