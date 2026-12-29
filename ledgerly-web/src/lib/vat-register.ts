import { nepalToday } from "./outstanding-aging";
import { bsDateLabel } from "./bikram-sambat";

type Document = {
  id: string;
  status: string;
  total_minor: unknown;
  tax_minor: unknown;
  party_id?: string | null;
  parties?: { name?: string | null } | null;
  invoice_number?: string;
  bill_number?: string;
  issued_at?: string;
  billed_at?: string;
  sale_type?: string;
};
export type VatIdentity = {
  id: string;
  document_kind: "sale" | "purchase";
  party_name: string | null;
  tax_id: string | null;
};
type Party = { id: string; tax_number?: string | null };
function minor(value: unknown) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value)))
    throw new Error("Invalid VAT register amount");
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error("Invalid VAT register amount");
  return n;
}

export function vatRegister(
  sales: Document[],
  purchases: Document[],
  parties: Party[],
  identities: VatIdentity[] = [],
) {
  const captured = new Map(identities.map((v) => [v.document_kind + ":" + v.id, v]));
  const currentTaxIds = new Map(parties.map((p) => [p.id, p.tax_number ?? ""]));
  function row(doc: Document, kind: "Sale" | "Purchase") {
    const date = new Date((kind === "Sale" ? doc.issued_at : doc.billed_at) ?? "");
    if (!Number.isFinite(date.getTime())) throw new Error("Invalid VAT register date");
    const ad = nepalToday(date);
    const total = minor(doc.total_minor);
    const tax = minor(doc.tax_minor);
    if (tax > total) throw new Error("Invalid VAT register tax");
    const snapshot = captured.get(kind.toLowerCase() + ":" + doc.id);
    const taxId = snapshot
      ? (snapshot.tax_id ?? "")
      : (currentTaxIds.get(doc.party_id ?? "") ?? "");
    const active = ["paid", "partial", "unpaid"].includes(doc.status);
    const flags = [
      !active ? "Reversal/status requires review" : "",
      tax === 0 ? "Zero tax: classification unknown" : "",
      !taxId ? "PAN/VAT unavailable" : "",
      !snapshot ? "Historical identity unavailable (current record only)" : "",
    ].filter(Boolean);
    return {
      id: doc.id,
      kind,
      ad,
      bs: bsDateLabel(ad),
      number: kind === "Sale" ? (doc.invoice_number ?? "") : (doc.bill_number ?? ""),
      party: snapshot ? (snapshot.party_name ?? "") : (doc.parties?.name ?? ""),
      identitySource: snapshot ? "At posting" : "Current record only",
      taxId,
      status: doc.status,
      total,
      tax,
      net: total - tax,
      active,
      review: flags.join("; "),
    };
  }
  return [
    ...sales.filter((s) => s.sale_type === "invoice").map((s) => row(s, "Sale")),
    ...purchases.map((p) => row(p, "Purchase")),
  ].sort((a, b) => b.ad.localeCompare(a.ad) || a.id.localeCompare(b.id));
}

/** Monthly Nepal calendar review. Never infer filing liability or deductible input tax. */
export function vatMonthlyReview(rows: ReturnType<typeof vatRegister>) {
  type Summary = {
    period: string;
    sales: number;
    salesTax: number;
    purchases: number;
    purchaseTax: number;
    activeCount: number;
    reviewCount: number;
    excludedCount: number;
  };
  const months = new Map<string, Summary>();
  function safeAdd(a: number, b: number) {
    const result = a + b;
    if (!Number.isSafeInteger(result)) throw new Error("VAT monthly total exceeds safe integer");
    return result;
  }
  for (const row of rows) {
    // Dates outside the verified BS calendar are explicitly grouped as Gregorian fallbacks.
    const period = /^\d{4}-\d{2}-\d{2} BS$/.test(row.bs)
      ? row.bs.slice(0, 7) + " BS"
      : row.ad.slice(0, 7) + " AD (BS unavailable)";
    const s = months.get(period) ?? {
      period,
      sales: 0,
      salesTax: 0,
      purchases: 0,
      purchaseTax: 0,
      activeCount: 0,
      reviewCount: 0,
      excludedCount: 0,
    };
    if (row.review) s.reviewCount++;
    if (!row.active) s.excludedCount++;
    else {
      s.activeCount++;
      if (row.kind === "Sale") {
        s.sales = safeAdd(s.sales, row.total);
        s.salesTax = safeAdd(s.salesTax, row.tax);
      } else {
        s.purchases = safeAdd(s.purchases, row.total);
        s.purchaseTax = safeAdd(s.purchaseTax, row.tax);
      }
    }
    months.set(period, s);
  }
  return [...months.values()];
}
