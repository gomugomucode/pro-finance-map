import { describe, expect, it } from "vitest";
import { barcodeLabelCode, parseLabelCount } from "../barcode-labels";

describe("product label validation", () => {
  it("encodes a saved barcode as CODE128, preserving leading zeros", () => {
    const label = barcodeLabelCode({ barcode: "00123456", sku: "SKU-123" });
    expect(label.code).toBe("00123456");
    expect(label.pattern).toMatch(/^110100[01]+1100011101011$/);
  });
  it("falls back to SKU and rejects unusable or oversized codes", () => {
    expect(barcodeLabelCode({ barcode: null, sku: "AB-12" }).code).toBe("AB-12");
    expect(() => barcodeLabelCode({ barcode: "नेपाल", sku: "ABC" })).toThrow();
    expect(() => barcodeLabelCode({ barcode: null, sku: null })).toThrow();
    expect(() => barcodeLabelCode({ barcode: "X".repeat(50), sku: null })).toThrow();
  });
  it("limits label print counts", () => {
    expect(parseLabelCount("100")).toBe(100);
    for (const value of ["0", "101", "1.5", "1e1", "", "NaN"])
      expect(() => parseLabelCount(value)).toThrow();
  });
});
