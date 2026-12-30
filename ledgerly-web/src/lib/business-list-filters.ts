import { isPostedInvoice } from "./business-dashboard";
import { isOverdue, nepalToday } from "./outstanding-aging";

type Sale = { sale_type: string; status: string; due_minor: number; due_date?: string | null };
export const SALE_FILTERS = [
  { value: "all", label: "All documents" },
  { value: "paid", label: "Paid" },
  { value: "due", label: "Outstanding" },
  { value: "overdue", label: "Overdue" },
  { value: "draft", label: "Open quotes" },
  { value: "converted", label: "Converted" },
  { value: "returned", label: "Returned" },
  { value: "cancelled", label: "Cancelled" },
] as const;
export type SaleFilter = (typeof SALE_FILTERS)[number]["value"];

export function matchesSaleFilter(sale: Sale, state: string, filter: SaleFilter, today: string) {
  if (filter === "all") return true;
  if (filter === "due") return isPostedInvoice(sale) && Number(sale.due_minor) > 0;
  if (filter === "overdue") return isOverdue(sale, today);
  if (filter === "paid") return isPostedInvoice(sale) && sale.status === "paid";
  if (filter === "draft" || filter === "converted")
    return sale.sale_type === "quotation" && state === filter;
  return sale.status === filter;
}

/** Compare accounting dates in the business's Nepal calendar day, not UTC midnight. */
export function nepalBusinessDate(timestamp: string) {
  return nepalToday(new Date(timestamp));
}

type Stock = {
  track_inventory: boolean;
  current_stock: number | string;
  min_stock_threshold: number | string;
};
export const STOCK_FILTERS = [
  { value: "all", label: "All products" },
  { value: "low", label: "Low stock" },
  { value: "out", label: "Out of stock" },
  { value: "untracked", label: "Not tracked" },
] as const;
export type StockFilter = (typeof STOCK_FILTERS)[number]["value"];
export function matchesStockFilter(product: Stock, filter: StockFilter) {
  if (filter === "all") return true;
  if (filter === "untracked") return !product.track_inventory;
  if (!product.track_inventory) return false;
  const qty = Number(product.current_stock);
  return filter === "out" ? qty <= 0 : qty > 0 && qty <= Number(product.min_stock_threshold);
}
