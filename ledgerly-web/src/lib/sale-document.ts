import { formatNepaliNumber } from "./business-accounting";
import type { SaleRecord, BusinessRecord, BusinessSettingsRecord } from "@/types/business";

export type SalePrintRecord = Pick<
  SaleRecord,
  | "id"
  | "business_id"
  | "invoice_number"
  | "sale_type"
  | "status"
  | "issued_at"
  | "subtotal_minor"
  | "discount_minor"
  | "tax_minor"
  | "total_minor"
  | "paid_minor"
  | "due_minor"
  | "due_date"
  | "notes"
> & {
  parties: { name: string } | null;
  sales_items: {
    id: string;
    item_name: string;
    quantity: number;
    unit_price_minor: number;
    discount_minor: number;
    tax_minor: number;
    line_total_minor: number;
  }[];
};

export function buildSaleDocument(
  sale: SalePrintRecord,
  business: Pick<BusinessRecord, "id" | "name" | "address" | "phone" | "tax_id">,
  settings: Pick<BusinessSettingsRecord, "currency" | "tax_label" | "invoice_footer_note">,
) {
  if (sale.business_id !== business.id)
    throw new Error("Invoice does not belong to the current business.");
  if (!sale.sales_items.length || sale.sales_items.length > 250)
    throw new Error("Invoice line items are unavailable.");
  const money = (v: number) => {
    if (!Number.isSafeInteger(v) || v < 0) throw new Error("Invoice contains an invalid amount.");
    return formatNepaliNumber(v, settings.currency);
  };
  const titles: Record<SalePrintRecord["sale_type"], string> = {
    invoice: "Invoice",
    quotation: "Quotation",
    return: "Sales return",
  };
  const status =
    sale.status === "cancelled"
      ? "CANCELLED"
      : sale.status === "returned"
        ? "RETURNED"
        : sale.sale_type === "quotation"
          ? "QUOTATION — NOT A TAX INVOICE"
          : sale.status.toUpperCase();
  return {
    title: titles[sale.sale_type],
    number: sale.invoice_number,
    status,
    business: [
      business.name,
      business.address,
      business.phone,
      business.tax_id ? "PAN/VAT: " + business.tax_id : null,
    ].filter((v): v is string => Boolean(v)),
    date: new Date(sale.issued_at).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu" }),
    customer: sale.parties?.name || "Walk-in customer",
    dueDate: sale.due_date,
    items: sale.sales_items.map((i) => {
      if (!Number.isFinite(Number(i.quantity)) || Number(i.quantity) <= 0)
        throw new Error("Invalid invoice quantity.");
      return [
        i.item_name,
        String(i.quantity),
        money(i.unit_price_minor),
        money(i.discount_minor),
        money(i.tax_minor),
        money(i.line_total_minor),
      ];
    }),
    totals: [
      ["Subtotal", money(sale.subtotal_minor)],
      ["Discount", money(sale.discount_minor)],
      [settings.tax_label || "Tax", money(sale.tax_minor)],
      ["Total", money(sale.total_minor)],
      ["Recorded payment", money(sale.paid_minor)],
      ["Recorded balance due", money(sale.due_minor)],
    ],
    note: sale.notes,
    footer: settings.invoice_footer_note,
  };
}

export type SaleDocument = ReturnType<typeof buildSaleDocument>;
export const saleDocumentHeaders = ["Item", "Qty", "Rate", "Discount", "Tax", "Amount"];

/** Print only the receipt, not the app or overlay. No external URLs or untrusted HTML. */
export function printSaleDocument(document: SaleDocument, layout: "a4" | "thermal") {
  const popup = window.open("", "_blank");
  if (!popup) throw new Error("Allow popups to open the print preview.");
  popup.opener = null;
  try {
    const doc = popup.document;
    doc.title = document.title + " " + document.number;
    const style = doc.createElement("style");
    style.textContent = `@page { size: ${layout === "a4" ? "A4" : "auto"}; margin: ${layout === "a4" ? "12mm" : "3mm"}; }
      * { box-sizing: border-box; } body { margin: 0; color: #111; font: ${layout === "a4" ? "12px" : "10px"} Arial, sans-serif; }
      main { width: 100%; max-width: ${layout === "a4" ? "none" : "74mm"}; } h1, h2, p { margin: 0 0 5px; overflow-wrap: anywhere; }
      h1 { font-size: 17px; } h2 { font-size: 14px; } .status { font-weight: bold; border: 1px solid; padding: 4px; display: inline-block; }
      table { border-collapse: collapse; width: 100%; margin: 12px 0; } th, td { text-align: right; border-bottom: 1px solid #ccc; padding: 4px 2px; overflow-wrap: anywhere; } th:first-child, td:first-child { text-align: left; }
      tr { break-inside: avoid; } thead { display: table-header-group; } .total { display: flex; justify-content: space-between; gap: 5px; padding: 3px 0; }
      .summary { margin-left: auto; max-width: ${layout === "a4" ? "270px" : "none"}; } .strong { font-weight: bold; border-top: 1px solid; } .foot { white-space: pre-wrap; margin-top: 12px; }`;
    doc.head.append(style);
    const main = doc.createElement("main");
    function add(tag: string, text: string, cls?: string, parent: HTMLElement = main) {
      const el = doc.createElement(tag);
      el.textContent = text;
      if (cls) el.className = cls;
      parent.append(el);
      return el;
    }
    document.business.forEach((v, i) => add(i === 0 ? "h1" : "p", v));
    add("h2", document.title + " · " + document.number);
    add("p", document.status, "status");
    add("p", document.date + " (NPT)");
    add("p", "Customer: " + document.customer);
    if (document.dueDate) add("p", "Due date: " + document.dueDate);
    if (layout === "a4") {
      const table = doc.createElement("table");
      const head = table.createTHead().insertRow();
      saleDocumentHeaders.forEach((header) => add("th", header, undefined, head));
      const body = table.createTBody();
      document.items.forEach((item) => {
        const tr = body.insertRow();
        item.forEach((value) => add("td", value, undefined, tr));
      });
      main.append(table);
    } else {
      document.items.forEach(([name, qty, rate, discount, tax, amount]) => {
        const item = doc.createElement("section");
        item.style.cssText = "border-bottom:1px dashed #aaa;padding:5px 0;break-inside:avoid";
        add("strong", name, undefined, item);
        add("p", qty + " × " + rate + "  |  " + amount, undefined, item);
        add("p", "Discount: " + discount + " · Tax: " + tax, undefined, item);
        main.append(item);
      });
    }
    const summary = doc.createElement("section");
    summary.className = "summary";
    document.totals.forEach(([label, value], index) => {
      const line = doc.createElement("div");
      line.className = "total" + (index === 3 ? " strong" : "");
      add("span", label, undefined, line);
      add("span", value, undefined, line);
      summary.append(line);
    });
    main.append(summary);
    if (document.note) add("p", document.note, "foot");
    if (document.footer) add("p", document.footer, "foot");
    doc.body.append(main);
    popup.focus();
    popup.print();
  } catch (e) {
    popup.close();
    throw e;
  }
}
