import { describe, expect, it } from "vitest";
import { parseInventoryCsv, productCsvHeaders } from "../inventory-import";
const header = productCsvHeaders.join(",");
const row = '"Rice, premium",SKU001,00123,kg,10.25,15,13,16,13,2.125,1';
describe("stock CSV import", () => {
  it("preserves codes, price precision and fractional stock", () => {
    const [product] = parseInventoryCsv("\uFEFF" + header + "\r\n" + row);
    expect(product).toMatchObject({
      name: "Rice, premium",
      barcode: "00123",
      purchase_price_minor: 1025,
      tax_rate_bps: 1300,
      current_stock: 2.125,
    });
  });
  it("rejects duplicate codes, invalid currency, malformed cells and invalid quantity", () => {
    for (const csv of [
      row + "\n" + row,
      row.replace("10.25", "-1"),
      row.replace("2.125", "2.1234"),
      row.replace('"Rice, premium"', '"Rice'),
      row.replace("SKU001", ""),
    ])
      expect(() => parseInventoryCsv(header + "\n" + csv)).toThrow();
  });
});
