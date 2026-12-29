import { describe, expect, it } from "vitest";
import { readSheet } from "read-excel-file/node";
import { parseInventoryCsv, productCsvHeaders } from "../inventory-import";
import { validateWorkbookArchive, workbookCellsToCsv } from "../inventory-xlsx";
const workbook =
  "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";
const rows = [
  productCsvHeaders,
  ["Rice", "SKU001", "00123", "kg", 10.25, 15, 13, 16, 13, 2.125, 1],
].map((row) => row.map((value) => ({ value })));
const bytes = () => Uint8Array.from(Buffer.from(workbook, "base64")).buffer;
describe("Excel inventory import", () => {
  it("reads a real OOXML workbook, preserving text barcode and decimal price", async () => {
    validateWorkbookArchive(bytes());
    const cells = await readSheet(Buffer.from(workbook, "base64"), 1, { detailed: true });
    expect(parseInventoryCsv(workbookCellsToCsv(cells))[0]).toMatchObject({
      barcode: "00123",
      purchase_price_minor: 1025,
      current_stock: 2.125,
    });
  });
  it("rejects formulas and number-valued identifiers", () => {
    const formula = structuredClone(rows);
    Object.assign(formula[1][4], { formula: "1+1" });
    expect(() => workbookCellsToCsv(formula)).toThrow("formulas");
    const numeric = structuredClone(rows);
    numeric[1][2] = { value: 123 };
    expect(() => workbookCellsToCsv(numeric)).toThrow("leading zeros");
  });
  it("rejects malformed and oversized expanded archives", () => {
    expect(() => validateWorkbookArchive(new ArrayBuffer(10))).toThrow();
    const copy = bytes();
    const view = new DataView(copy);
    const central = view.getUint32(copy.byteLength - 22 + 16, true);
    view.setUint32(central + 24, 20_000_000, true);
    expect(() => validateWorkbookArchive(copy)).toThrow("expands");
  });
  it("rejects extra columns and invalid money through the shared validator", () => {
    expect(() => workbookCellsToCsv([rows[0], [...rows[1], { value: "extra" }]])).toThrow(
      "columns",
    );
    const invalid = structuredClone(rows);
    invalid[1][4] = { value: 1.2345 };
    expect(() => workbookCellsToCsv(invalid)).toThrow();
  });
});
