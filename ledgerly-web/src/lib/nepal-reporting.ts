import { calendarDate, nepalToday } from "./outstanding-aging";
import { fiscalPeriod } from "./fiscal-period";

/** Modern Nepal business dates (AD), UTC+05:45, not Bikram Sambat conversion. */
export function nepalReportRange(from: string, to: string) {
  const date = (v: string, end: boolean) => {
    if (!v) return undefined;
    calendarDate.parse(v);
    if (v < "1986-01-01") throw new Error("Select a modern Nepal reporting date.");
    return new Date(v + (end ? "T23:59:59.999+05:45" : "T00:00:00.000+05:45")).toISOString();
  };
  if (from && to && from > to) throw new Error("Invalid report range.");
  return { from: date(from, false), to: date(to, true) };
}
export function nepalReportPreset(
  preset: "today" | "week" | "month" | "year" | "fiscal" | "previous fiscal" | "all",
  now: Date,
  startMonth = 7,
) {
  const today = nepalToday(now);
  if (preset === "all") return { from: "", to: "" };
  if (preset === "fiscal" || preset === "previous fiscal")
    return fiscalPeriod(startMonth, new Date(today + "T12:00:00Z"), preset === "fiscal" ? 0 : -1);
  const start = new Date(today + "T00:00:00Z");
  if (preset === "week") start.setUTCDate(start.getUTCDate() - 6);
  if (preset === "month") start.setUTCDate(1);
  if (preset === "year") start.setUTCMonth(0, 1);
  return { from: start.toISOString().slice(0, 10), to: today };
}
type TaxDocument = { status: string; total_minor: number; tax_minor: number };
export function documentTaxSummary(rows: TaxDocument[]) {
  return rows
    .filter((r) => ["paid", "partial", "unpaid"].includes(r.status))
    .reduce(
      (sum, row) => {
        if (
          !Number.isSafeInteger(row.total_minor) ||
          !Number.isSafeInteger(row.tax_minor) ||
          row.tax_minor < 0 ||
          row.total_minor < row.tax_minor
        )
          throw new Error("Invalid document tax amount.");
        const tax = sum.tax + row.tax_minor,
          net = sum.net + row.total_minor - row.tax_minor;
        if (!Number.isSafeInteger(tax) || !Number.isSafeInteger(net))
          throw new Error("Tax report exceeds safe amount.");
        return { count: sum.count + 1, tax, net };
      },
      { count: 0, tax: 0, net: 0 },
    );
}
