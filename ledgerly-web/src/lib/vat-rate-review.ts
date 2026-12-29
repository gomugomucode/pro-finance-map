import { bsDateLabel } from "./bikram-sambat";
export type RateRow = {
  id: string;
  local_day: string;
  document_kind: "sale" | "purchase";
  rate_bps: number;
  line_count: number | string;
  line_base_minor: number | string;
  tax_minor: number | string;
  documents_with_discount: number | string;
};
function minor(value: number | string) {
  if (typeof value === "string" && !/^\d+$/.test(value)) throw Error("Invalid VAT rate data");
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw Error("Invalid VAT rate data");
  return n;
}
export function vatRateReview(rows: RateRow[]) {
  const result = new Map<
    string,
    {
      period: string;
      kind: string;
      rate: number;
      lines: number;
      base: number;
      tax: number;
      discountDocs: number;
    }
  >();
  for (const r of rows) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(r.local_day) ||
      !["sale", "purchase"].includes(r.document_kind) ||
      !Number.isInteger(r.rate_bps) ||
      r.rate_bps < 0 ||
      r.rate_bps > 10000
    )
      throw Error("Invalid VAT rate data");
    const bs = bsDateLabel(r.local_day);
    const period = /^\d{4}-\d{2}-\d{2} BS$/.test(bs)
      ? bs.slice(0, 7) + " BS"
      : r.local_day.slice(0, 7) + " AD (BS unavailable)";
    const key = period + ":" + r.document_kind + ":" + r.rate_bps;
    const row = result.get(key) ?? {
      period,
      kind: r.document_kind,
      rate: r.rate_bps,
      lines: 0,
      base: 0,
      tax: 0,
      discountDocs: 0,
    };
    row.lines = minor(row.lines + minor(r.line_count));
    row.base = minor(row.base + minor(r.line_base_minor));
    row.tax = minor(row.tax + minor(r.tax_minor));
    row.discountDocs = minor(row.discountDocs + minor(r.documents_with_discount));
    result.set(key, row);
  }
  return [...result.values()].sort(
    (a, b) => b.period.localeCompare(a.period) || a.kind.localeCompare(b.kind) || a.rate - b.rate,
  );
}
