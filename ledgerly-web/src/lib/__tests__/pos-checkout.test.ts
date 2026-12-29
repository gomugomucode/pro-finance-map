import { describe, expect, it } from "vitest";
import {
  parsePosMoney,
  nextPosQuantity,
  posInvoice,
  preparePosSale,
  resolvePosScan,
  searchPosProducts,
  validatePosQuantity,
  type PosProduct,
  type PosCartLine,
} from "../pos-checkout";
import { canOpenBusinessRoute } from "../business-workflows";
import { hasPermission, ROLE_PERMISSION_PRESETS } from "../business-permissions";

const product: PosProduct = {
  id: "product-1",
  name: "Tea",
  sku: "T01",
  barcode: "012345",
  unit: "box",
  selling_price_minor: 10000,
  wholesale_price_minor: 8000,
  tax_rate_bps: 1300,
  current_stock: 5,
  track_inventory: true,
};
const line: PosCartLine = { productId: product.id, quantity: 2, pricing: "retail" };
const base = {
  businessId: "business-1",
  cart: [line],
  products: [product],
  customers: [{ id: "customer-1", name: "Buyer" }],
  accounts: [{ id: "cash-1", name: "Cash", account_type: "cash" as const }],
  allowNegativeStock: false,
  customerId: null,
  paymentMethod: "cash" as const,
  accountId: "cash-1",
  paidMinor: 22600,
};

describe("quick POS checkout", () => {
  it("searches product names and resolves exact scanner codes without ambiguous matches", () => {
    expect(searchPosProducts([product], "TE")).toEqual([product]);
    expect(resolvePosScan([product], " 012345 ")).toEqual(product);
    expect(resolvePosScan([product], "012")).toBeNull();
    expect(() => resolvePosScan([product, { ...product, id: "other" }], "T01")).toThrow(
      "More than one",
    );
  });
  it("calculates retail and wholesale price with integer minor units and tax", () => {
    expect(posInvoice([line], [product], false).totalMinor).toBe(22600);
    expect(posInvoice([{ ...line, pricing: "wholesale" }], [product], false).totalMinor).toBe(
      18080,
    );
    expect(() =>
      posInvoice(
        [{ ...line, pricing: "wholesale" }],
        [{ ...product, wholesale_price_minor: null }],
        false,
      ),
    ).toThrow("Invalid product price");
  });
  it("supports fractional stock and exact half-up minor unit rounding", () => {
    const fractional = {
      ...product,
      current_stock: 0.5,
      selling_price_minor: 105,
      tax_rate_bps: 0,
    };
    expect(nextPosQuantity(fractional, 0, false)).toBe(0.5);
    expect(nextPosQuantity(fractional, 0.5, false)).toBe(0.5);
    expect(posInvoice([{ ...line, quantity: 0.5 }], [fractional], false).totalMinor).toBe(53);
    expect(nextPosQuantity(product, 5, true)).toBe(6);
  });
  it("checks stock, valid quantities, active catalog, and duplicate lines", () => {
    expect(() => validatePosQuantity(product, 6, false)).toThrow("Not enough stock");
    expect(() => validatePosQuantity(product, 6, true)).not.toThrow();
    expect(() => validatePosQuantity(product, 0.0001, false)).toThrow("Quantity");
    expect(() => validatePosQuantity(product, NaN, false)).toThrow("Quantity");
    expect(() => posInvoice([line, line], [product], false)).toThrow("Duplicate");
    expect(() => posInvoice([line], [], false)).toThrow("active catalog");
  });
  it("prepares a full walk-in sale and rejects overpayment or a wrong account", () => {
    expect(preparePosSale(base)).toMatchObject({
      party_id: null,
      account_id: "cash-1",
      paid_minor: 22600,
      sale_type: "invoice",
    });
    expect(() => preparePosSale({ ...base, paidMinor: 22601 })).toThrow("Payment");
    expect(() => preparePosSale({ ...base, accountId: "other" })).toThrow(
      "matching payment account",
    );
    expect(() => preparePosSale({ ...base, paymentMethod: "bank_transfer" })).toThrow(
      "matching payment account",
    );
  });
  it("requires a customer for partial and credit sales, validates customer and removes unused payment account", () => {
    expect(() => preparePosSale({ ...base, paidMinor: 10000 })).toThrow("customer");
    expect(preparePosSale({ ...base, customerId: "customer-1", paidMinor: 10000 })).toMatchObject({
      paid_minor: 10000,
      party_id: "customer-1",
    });
    expect(
      preparePosSale({ ...base, customerId: "customer-1", paidMinor: 0, paymentMethod: "credit" }),
    ).toMatchObject({ account_id: null, paid_minor: 0, payment_method: "credit" });
    expect(() => preparePosSale({ ...base, customerId: "other" })).toThrow("active customer");
    expect(() =>
      preparePosSale({ ...base, customerId: "customer-1", paymentMethod: "credit" }),
    ).toThrow("Credit sales");
  });
  it("rejects ambiguous, negative and unsafe money values", () => {
    expect(parsePosMoney(" 10.25 ")).toBe(1025);
    expect(parsePosMoney("0.01")).toBe(1);
    for (const value of ["", "-2", "1e3", "5.123", "Infinity", "9007199254740992"])
      expect(() => parsePosMoney(value)).toThrow();
  });
  it("allows the register only for authorized sales staff in a ready business", () => {
    const can = (role: string) => (permission: Parameters<typeof hasPermission>[1]) =>
      hasPermission(ROLE_PERMISSION_PRESETS[role], permission);
    expect(canOpenBusinessRoute("/pos", can("cashier"), true, true)).toBe(true);
    expect(canOpenBusinessRoute("/pos", can("accountant"), true, true)).toBe(false);
    expect(canOpenBusinessRoute("/pos", can("owner"), false, true)).toBe(false);
    expect(canOpenBusinessRoute("/pos", can("owner"), true, false)).toBe(false);
  });
});
