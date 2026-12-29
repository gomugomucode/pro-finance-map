import { parseInventoryCsv, productCsvHeaders } from "./inventory-import";

export const maxWorkbookBytes = 512_000;
const maxExpandedBytes = 6_000_000;
type WorkbookCell = { value: unknown; formula?: string } | null;

/** Inspect the ZIP central directory before decompressing. Reject ZIP64, encrypted,
 * multi-disk, oversized or malformed archives. Parsing itself runs in a bounded
 * browser worker, never on the application server. */
export function validateWorkbookArchive(buffer: ArrayBuffer) {
  if (buffer.byteLength < 22 || buffer.byteLength > maxWorkbookBytes)
    throw new Error("Excel workbook must be at most 512 KB.");
  const v = new DataView(buffer);
  let end = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65_557); i--) {
    if (
      v.getUint32(i, true) === 0x06054b50 &&
      i + 22 + v.getUint16(i + 20, true) === buffer.byteLength
    ) {
      end = i;
      break;
    }
  }
  const invalid = () => {
    throw new Error("Unsupported or malformed Excel file.");
  };
  if (end < 0) return invalid();
  const count = v.getUint16(end + 10, true);
  const size = v.getUint32(end + 12, true);
  let pos = v.getUint32(end + 16, true);
  if (
    v.getUint16(end + 4, true) ||
    v.getUint16(end + 6, true) ||
    v.getUint16(end + 8, true) !== count ||
    count < 1 ||
    count > 128 ||
    pos + size !== end
  )
    return invalid();
  let expanded = 0;
  for (let n = 0; n < count; n++) {
    if (pos + 46 > end || v.getUint32(pos, true) !== 0x02014b50) return invalid();
    const flags = v.getUint16(pos + 8, true);
    const method = v.getUint16(pos + 10, true);
    const compressed = v.getUint32(pos + 20, true);
    const uncompressed = v.getUint32(pos + 24, true);
    const local = v.getUint32(pos + 42, true);
    if (
      flags & 1 ||
      (method !== 0 && method !== 8) ||
      local + 30 > end ||
      v.getUint32(local, true) !== 0x04034b50 ||
      compressed > buffer.byteLength ||
      v.getUint16(pos + 34, true)
    )
      return invalid();
    const dataStart = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    if (dataStart + compressed > end) return invalid();
    expanded += uncompressed;
    if (expanded > maxExpandedBytes)
      throw new Error("Excel workbook expands beyond the import limit.");
    pos +=
      46 + v.getUint16(pos + 28, true) + v.getUint16(pos + 30, true) + v.getUint16(pos + 32, true);
    if (pos > end) return invalid();
  }
  if (pos !== end) return invalid();
}

/** Convert values-only cells to a strict CSV payload, retaining identifier text.
 * This is data transport, not a spreadsheet export; server CSV validation remains authoritative. */
export function workbookCellsToCsv(cells: readonly (readonly WorkbookCell[])[]) {
  if (cells.length < 2 || cells.length > 201) throw new Error("Import 1–200 products per batch.");
  const rows = cells.map((row, r) => {
    if (row.length > productCsvHeaders.length) throw new Error("Use only the template columns.");
    return Array.from({ length: productCsvHeaders.length }, (_, c) => {
      const cell = row[c];
      if (cell?.formula != null)
        throw new Error(`Row ${r + 1}: formulas are not allowed. Paste values only.`);
      const value = cell?.value;
      if (value == null) return "";
      if (typeof value === "string") return value;
      if (typeof value === "number" && Number.isFinite(value) && r > 0 && c >= 4)
        return String(value);
      if (typeof value === "number" && (c === 1 || c === 2))
        throw new Error(`Row ${r + 1}: format SKU and barcode as text to preserve leading zeros.`);
      throw new Error(`Row ${r + 1}: use text or decimal numbers in the template columns.`);
    });
  });
  const csv = rows
    .map((row) => row.map((value) => '"' + value.replace(/"/g, '""') + '"').join(","))
    .join("\r\n");
  parseInventoryCsv(csv);
  return csv;
}
