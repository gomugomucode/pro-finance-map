import { computeInvoiceTotals } from "./business-accounting";
import type { ProductRecord, BusinessAccountRecord } from "@/types/business";

export type PosProduct = Pick<
  ProductRecord,
  | "id"
  | "name"
  | "sku"
  | "barcode"
  | "unit"
  | "selling_price_minor"
  | "wholesale_price_minor"
  | "tax_rate_bps"
  | "current_stock"
  | "track_inventory"
>;
export type PosAccount = Pick<BusinessAccountRecord, "id" | "name" | "account_type">;
export type PosCustomer = { id: string; name: string };
export type PosCartLine = { productId: string; quantity: number; pricing: "retail" | "wholesale" };
export type PosPaymentMethod = "cash" | "bank_transfer" | "qr_wallet" | "credit";

export function searchPosProducts(products: readonly PosProduct[], search: string) {
  const term = search.trim().toLowerCase();
  return products.filter((p) =>
    [p.name, p.sku, p.barcode].some((v) => v?.toLowerCase().includes(term)),
  );
}

export function resolvePosScan(products: readonly PosProduct[], code: string) {
  const term = code.trim().toLowerCase();
  if (!term) return null;
  const matches = products.filter((p) => [p.sku, p.barcode].some((v) => v?.toLowerCase() === term));
  if (matches.length > 1)
    throw new Error("More than one product uses this code. Select the product manually.");
  return matches[0] ?? null;
}

export function parsePosMoney(value: string): number {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim()))
    throw new Error("Enter a non-negative amount with up to two decimal places.");
  const [whole, fraction = ""] = value.trim().split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(amount)) throw new Error("Amount is too large.");
  return amount;
}

export function validatePosQuantity(
  product: PosProduct,
  quantity: number,
  allowNegativeStock: boolean,
) {
  if (
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    quantity > 1_000_000 ||
    Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 1e-6
  ) {
    throw new Error("Quantity must be positive, with up to three decimal places.");
  }
  if (product.track_inventory && !allowNegativeStock && quantity > Number(product.current_stock)) {
    throw new Error(`Not enough stock for ${product.name}.`);
  }
}

/** Add one retail unit, or the available fractional quantity for an inventory-tracked product. */
export function nextPosQuantity(product: PosProduct, current: number, allowNegativeStock: boolean) {
  const next =
    product.track_inventory && !allowNegativeStock
      ? Math.min(current + 1, Number(product.current_stock))
      : current + 1;
  return Math.round(next * 1000) / 1000;
}

export function posInvoice(
  cart: readonly PosCartLine[],
  products: readonly PosProduct[],
  allowNegativeStock: boolean,
) {
  if (!cart.length || cart.length > 250) throw new Error("Add between 1 and 250 different items.");
  const ids = new Set<string>();
  const items = cart.map((line) => {
    if (ids.has(line.productId)) throw new Error("Duplicate cart item.");
    ids.add(line.productId);
    const product = products.find((p) => p.id === line.productId);
    if (!product) throw new Error("An item is no longer in the active catalog.");
    validatePosQuantity(product, line.quantity, allowNegativeStock);
    const price =
      line.pricing === "wholesale" ? product.wholesale_price_minor : product.selling_price_minor;
    if (price == null || !Number.isSafeInteger(price) || price < 0)
      throw new Error("Invalid product price.");
    if (
      !Number.isInteger(product.tax_rate_bps) ||
      product.tax_rate_bps < 0 ||
      product.tax_rate_bps > 10000
    )
      throw new Error("Invalid product tax rate.");
    return {
      productId: product.id,
      itemName: product.name,
      quantity: line.quantity,
      unitPriceMinor: price,
      discountMinor: 0,
      taxRateBps: product.tax_rate_bps,
    };
  });
  const totals = computeInvoiceTotals(items);
  if (!Number.isSafeInteger(totals.totalMinor)) throw new Error("Invoice total is too large.");
  return totals;
}

export function posPaymentAccountType(method: PosPaymentMethod): PosAccount["account_type"] | null {
  return method === "cash"
    ? "cash"
    : method === "bank_transfer"
      ? "bank"
      : method === "qr_wallet"
        ? "wallet"
        : null;
}

export function preparePosSale(options: {
  businessId: string;
  cart: readonly PosCartLine[];
  products: readonly PosProduct[];
  customers: readonly PosCustomer[];
  accounts: readonly PosAccount[];
  allowNegativeStock: boolean;
  customerId: string | null;
  paymentMethod: PosPaymentMethod;
  accountId: string | null;
  paidMinor: number;
}) {
  const {
    businessId,
    cart,
    products,
    customers,
    accounts,
    allowNegativeStock,
    customerId,
    paymentMethod,
    accountId,
    paidMinor,
  } = options;
  const totals = posInvoice(cart, products, allowNegativeStock);
  if (!Number.isSafeInteger(paidMinor) || paidMinor < 0 || paidMinor > totals.totalMinor)
    throw new Error("Payment must be between zero and the invoice total.");
  if (customerId && !customers.some((c) => c.id === customerId))
    throw new Error("Select an active customer.");
  if (!customerId && paidMinor < totals.totalMinor)
    throw new Error("Select a customer for an unpaid or partial sale.");
  if (paymentMethod === "credit" && paidMinor !== 0)
    throw new Error("Credit sales cannot record a payment.");
  if (
    paidMinor > 0 &&
    !accounts.some(
      (a) => a.id === accountId && a.account_type === posPaymentAccountType(paymentMethod),
    )
  )
    throw new Error("Select a matching payment account.");
  return {
    business_id: businessId,
    party_id: customerId,
    sale_type: "invoice" as const,
    discount_minor: 0,
    paid_minor: paidMinor,
    payment_method: paidMinor === 0 ? "credit" : paymentMethod,
    account_id: paidMinor > 0 ? accountId : null,
    items: totals.lines.map((l) => ({
      product_id: l.productId,
      item_name: l.itemName,
      quantity: l.quantity,
      unit_price_minor: l.unitPriceMinor,
      discount_minor: 0,
      tax_rate_bps: l.taxRateBps ?? 0,
    })),
  };
}
