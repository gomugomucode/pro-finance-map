import { parsePosMoney } from "./pos-checkout";

export const productCsvHeaders = [
  "name",
  "sku",
  "barcode",
  "unit",
  "purchase_price",
  "selling_price",
  "wholesale_price",
  "mrp",
  "tax_percent",
  "opening_stock",
  "minimum_stock",
] as const;

/** Strict comma-separated UTF-8, including quoted commas, quotes and newlines. */
function parseCsv(text: string): string[][] {
  if (text.length > 256_000) throw new Error("CSV exceeds 256,000 characters.");
  text = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [],
    field = "",
    quoted = false,
    endedQuote = false;
  const cell = () => {
    row.push(field);
    field = "";
    endedQuote = false;
  };
  const line = () => {
    cell();
    if (row.some((v) => v.trim())) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
        endedQuote = true;
      } else field += c;
    } else if (c === ",") cell();
    else if (c === "\n" || c === "\r") {
      line();
      if (c === "\r" && text[i + 1] === "\n") i++;
    } else if (c === '"' && !field && !endedQuote) quoted = true;
    else {
      if (endedQuote || c === '"') throw new Error("Malformed CSV quoting.");
      field += c;
    }
  }
  if (quoted) throw new Error("Unclosed CSV quotation.");
  line();
  return rows;
}

function quantity(text: string) {
  if (!/^\d+(?:\.\d{1,3})?$/.test(text) || Number(text) > 1_000_000)
    throw new Error("Stock must be non-negative, at most 1,000,000, with up to three decimals.");
  return Number(text);
}

export function parseInventoryCsv(text: string) {
  const [header, ...rows] = parseCsv(text);
  if (
    !header ||
    header.length !== productCsvHeaders.length ||
    header.some((v, i) => v.trim() !== productCsvHeaders[i])
  )
    throw new Error("Use the exact column headers from the download template.");
  if (!rows.length || rows.length > 200) throw new Error("Import 1–200 products per batch.");
  const codes = new Set<string>();
  return rows.map((raw, i) => {
    try {
      if (raw.length !== header.length) throw new Error("Column count does not match template.");
      const [name, sku, barcode, unit, purchase, selling, wholesale, mrp, tax, stock, minimum] =
        raw.map((v) => v.trim());
      if (
        !name ||
        name.length > 120 ||
        !unit ||
        unit.length > 20 ||
        !sku ||
        sku.length > 50 ||
        barcode.length > 60
      )
        throw new Error("Name, unique SKU and unit are required; check field lengths.");
      if (/[^\x20-\x7e]/.test(sku + barcode))
        throw new Error("SKU and barcode must use printable ASCII characters.");
      for (const code of new Set([sku, barcode].filter(Boolean).map((v) => v.toLowerCase()))) {
        if (codes.has(code)) throw new Error("Duplicate SKU or barcode in file.");
        codes.add(code);
      }
      const taxBps = parsePosMoney(tax || "0");
      if (taxBps > 10000) throw new Error("Tax must be at most 100%.");
      return {
        name,
        sku,
        barcode: barcode || null,
        unit,
        purchase_price_minor: parsePosMoney(purchase),
        selling_price_minor: parsePosMoney(selling),
        wholesale_price_minor: wholesale ? parsePosMoney(wholesale) : null,
        mrp_minor: mrp ? parsePosMoney(mrp) : null,
        tax_rate_bps: taxBps,
        current_stock: quantity(stock || "0"),
        min_stock_threshold: quantity(minimum || "5"),
        track_inventory: true,
      };
    } catch (e) {
      throw new Error(`Row ${i + 2}: ${(e as Error).message}`);
    }
  });
}
