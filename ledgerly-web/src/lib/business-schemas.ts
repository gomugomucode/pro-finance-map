import { calendarDate } from "./outstanding-aging";
import { z } from "zod";

export const businessCreateInput = z.object({
  name: z.string().trim().min(2, "Business name is required").max(100),
  business_type: z.string().trim().min(1).max(50).default("retail"),
  currency: z.string().length(3).default("NPR"),
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  address: z.string().max(200).optional().nullable(),
  tax_id: z.string().max(50).optional().nullable(),
});

export const businessSettingsInput = z.object({
  business_id: z.string().uuid(),
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  address: z.string().max(200).optional().nullable(),
  tax_id: z.string().max(50).optional().nullable(),
  logo_url: z.string().max(500).optional().nullable(),
  currency: z.string().length(3).optional(),
  tax_label: z.string().max(20).optional(),
  default_tax_rate_bps: z.number().int().min(0).max(10000).optional(),
  invoice_prefix: z.string().min(1).max(15).optional(),
  purchase_prefix: z.string().min(1).max(15).optional(),
  fiscal_year_start_month: z.number().int().min(1).max(12).optional(),
  date_format: z.string().max(20).optional(),
  allow_negative_stock: z.boolean().optional(),
  invoice_footer_note: z.string().max(300).optional().nullable(),
  show_platform_branding: z.boolean().optional(),
  notification_prefs: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
    .optional(),
});

export const partyInput = z.object({
  business_id: z.string().uuid(),
  type: z.enum(["customer", "supplier", "both"]),
  category_name: z.string().max(50).optional().nullable(),
  name: z.string().trim().min(1, "Party name is required").max(100),
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  address: z.string().max(200).optional().nullable(),
  tax_number: z.string().max(50).optional().nullable(),
  opening_balance_minor: z.number().int().min(0).default(0),
  opening_balance_type: z.enum(["receivable", "payable"]).default("receivable"),
  notes: z.string().max(500).optional().nullable(),
});

export const productInput = z.object({
  business_id: z.string().uuid(),
  category_id: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(1, "Product name is required").max(120),
  sku: z.string().max(50).optional().nullable(),
  barcode: z.string().max(60).optional().nullable(),
  unit: z.string().trim().min(1).max(20).default("pcs"),
  purchase_price_minor: z.number().int().min(0),
  selling_price_minor: z.number().int().min(0),
  wholesale_price_minor: z.number().int().min(0).optional().nullable(),
  mrp_minor: z.number().int().min(0).optional().nullable(),
  tax_rate_bps: z.number().int().min(0).max(10000).default(0),
  current_stock: z.number().min(0).default(0),
  min_stock_threshold: z.number().min(0).default(5),
  track_inventory: z.boolean().default(true),
});

export const stockAdjustmentInput = z.object({
  business_id: z.string().uuid(),
  product_id: z.string().uuid(),
  direction: z.enum(["in", "out"]),
  quantity: z.number().positive("Quantity must be greater than 0"),
  unit_cost_minor: z.number().int().min(0).optional(),
  note: z.string().max(250).optional().nullable(),
});

export const saleItemInput = z.object({
  product_id: z.string().uuid().optional().nullable(),
  item_name: z.string().trim().min(1).max(120),
  quantity: z.number().positive(),
  unit_price_minor: z.number().int().min(0),
  discount_minor: z.number().int().min(0).default(0),
  tax_rate_bps: z.number().int().min(0).max(10000).default(0),
});

export const createSaleInput = z.object({
  business_id: z.string().uuid(),
  party_id: z.string().uuid().optional().nullable(),
  sale_type: z.enum(["invoice", "quotation"]).default("invoice"),
  items: z.array(saleItemInput).min(1, "Add at least one item").max(250),
  discount_minor: z.number().int().min(0).default(0),
  paid_minor: z.number().int().min(0).default(0),
  payment_method: z.string().max(40).default("cash"),
  account_id: z.string().uuid().optional().nullable(),
  issued_at: z.string().optional(),
  due_date: calendarDate.optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export const purchaseItemInput = z.object({
  product_id: z.string().uuid().optional().nullable(),
  item_name: z.string().trim().min(1).max(120),
  quantity: z.number().positive(),
  unit_cost_minor: z.number().int().min(0),
  discount_minor: z.number().int().min(0).default(0),
  tax_rate_bps: z.number().int().min(0).max(10000).default(0),
});

export const createPurchaseInput = z.object({
  business_id: z.string().uuid(),
  party_id: z.string().uuid().optional().nullable(),
  items: z.array(purchaseItemInput).min(1, "Add at least one item").max(250),
  discount_minor: z.number().int().min(0).default(0),
  paid_minor: z.number().int().min(0).default(0),
  payment_method: z.string().max(40).default("cash"),
  account_id: z.string().uuid().optional().nullable(),
  billed_at: z.string().optional(),
  due_date: calendarDate.optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export const partyPaymentInput = z.object({
  business_id: z.string().uuid(),
  party_id: z.string().uuid(),
  direction: z.enum(["in", "out"]),
  amount_minor: z.number().int().positive("Payment amount must be positive"),
  account_id: z.string().uuid().optional().nullable(),
  sale_id: z.string().uuid().optional().nullable(),
  purchase_id: z.string().uuid().optional().nullable(),
  payment_method: z.string().max(40).default("cash"),
  reference_number: z.string().max(80).optional().nullable(),
  note: z.string().max(300).optional().nullable(),
  paid_at: z.string().optional(),
});

export const businessExpenseInput = z.object({
  business_id: z.string().uuid(),
  category_id: z.string().uuid().optional().nullable(),
  account_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(1).max(120),
  amount_minor: z.number().int().positive("Expense amount must be positive"),
  payment_method: z.string().max(40).default("cash"),
  vendor_name: z.string().max(100).optional().nullable(),
  reference_number: z.string().max(80).optional().nullable(),
  occurred_at: z.string().optional(),
  notes: z.string().max(500).optional().nullable(),
});

export const businessAccountInput = z.object({
  business_id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  account_type: z.enum(["cash", "bank", "wallet"]),
  bank_name: z.string().max(80).optional().nullable(),
  account_number: z.string().max(60).optional().nullable(),
  opening_balance_minor: z.number().int().default(0),
});

export const accountTransferInput = z.object({
  business_id: z.string().uuid(),
  from_account_id: z.string().uuid(),
  to_account_id: z.string().uuid(),
  amount_minor: z.number().int().positive("Transfer amount must be positive"),
  note: z.string().max(250).optional().nullable(),
  occurred_at: z.string().optional(),
});

export const inviteStaffInput = z.object({
  business_id: z.string().uuid(),
  email: z.string().email("Valid email required"),
  display_name: z.string().trim().min(1).max(80),
  role_id: z.string().uuid(),
});
