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
