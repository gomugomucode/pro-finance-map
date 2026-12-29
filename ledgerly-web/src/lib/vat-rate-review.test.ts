import { expect, it } from "vitest";
import { vatRateReview, type RateRow } from "./vat-rate-review";
const base: RateRow = {
  id: "1",
  local_day: "2026-12-29",
  document_kind: "sale",
  rate_bps: 1300,
  line_count: 1,
  line_base_minor: "1000",
  tax_minor: 130,
  documents_with_discount: 1,
};
it("groups rates by BS month and document type without inferring input credit", () => {
  const rows = vatRateReview([
    base,
    { ...base, id: "2" },
    { ...base, id: "3", rate_bps: 0, tax_minor: 0 },
    { ...base, id: "4", document_kind: "purchase" },
  ]);
  expect(rows).toHaveLength(3);
  expect(rows.find((x) => x.kind === "sale" && x.rate === 1300)).toMatchObject({
    base: 2000,
    tax: 260,
    lines: 2,
    discountDocs: 2,
  });
});
it("rejects unsafe amounts and invalid rates", () => {
  expect(() => vatRateReview([{ ...base, rate_bps: -1 }])).toThrow();
  expect(() => vatRateReview([{ ...base, line_base_minor: "999999999999999999999" }])).toThrow();
});

it("flags divergent tax and missing line groups without treating reversals as active", async () => {
  const { vatTaxExceptions } = await import("./vat-rate-review");
  const period = vatRateReview([base])[0].period;
  const doc = {
    bs: period.slice(0, 7) + "-01 BS",
    ad: base.local_day,
    kind: "Sale" as const,
    active: true,
    tax: 130,
  };
  expect(vatTaxExceptions([base], [doc])).toEqual([]);
  expect(vatTaxExceptions([base], [{ ...doc, tax: 120 }])).toMatchObject([
    { documentTax: 120, lineTax: 130 },
  ]);
  expect(vatTaxExceptions([], [{ ...doc, tax: 0 }])).toMatchObject([{ documents: 1, lines: 0 }]);
  expect(vatTaxExceptions([], [{ ...doc, active: false }])).toEqual([]);
  expect(vatTaxExceptions([base], [])).toMatchObject([{ documents: 0, lines: 1 }]);
});
