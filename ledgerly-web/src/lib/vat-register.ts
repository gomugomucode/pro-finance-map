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
type Party = { id: string; tax_number?: string | null };
function minor(value: unknown) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value)))
    throw new Error("Invalid VAT register amount");
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error("Invalid VAT register amount");
  return n;
}

export function vatRegister(sales: Document[], purchases: Document[], parties: Party[]) {
  const currentTaxIds = new Map(parties.map((p) => [p.id, p.tax_number ?? ""]));
  function row(doc: Document, kind: "Sale" | "Purchase") {
    const date = new Date((kind === "Sale" ? doc.issued_at : doc.billed_at) ?? "");
    if (!Number.isFinite(date.getTime())) throw new Error("Invalid VAT register date");
    const ad = nepalToday(date);
    const total = minor(doc.total_minor);
    const tax = minor(doc.tax_minor);
    if (tax > total) throw new Error("Invalid VAT register tax");
    const taxId = currentTaxIds.get(doc.party_id ?? "") ?? "";
    const active = ["paid", "partial", "unpaid"].includes(doc.status);
    const flags = [
      !active ? "Reversal/status requires review" : "",
      tax === 0 ? "Zero tax: classification unknown" : "",
      !taxId ? "Current PAN/VAT unavailable" : "",
    ].filter(Boolean);
    return {
      id: doc.id,
      kind,
      ad,
      bs: bsDateLabel(ad),
      number: kind === "Sale" ? (doc.invoice_number ?? "") : (doc.bill_number ?? ""),
      party: doc.parties?.name ?? "",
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
