export type BusinessRoleKey = "owner" | "manager" | "cashier" | "accountant";

export interface BusinessRecord {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  business_type: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  tax_id: string | null;
  logo_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface BusinessSettingsRecord {
  business_id: string;
  currency: string;
  tax_label: string;
  default_tax_rate_bps: number;
  invoice_prefix: string;
  next_invoice_number: number;
  purchase_prefix: string;
  next_purchase_number: number;
  fiscal_year_start_month: number;
  date_format: string;
  allow_negative_stock: boolean;
  invoice_footer_note: string | null;
  show_platform_branding: boolean;
  notification_prefs: Record<string, string | number | boolean | null>;
}

export interface PartyRecord {
  id: string;
  business_id: string;
  type: "customer" | "supplier" | "both";
  category_name: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  tax_number: string | null;
  opening_balance_minor: number;
  opening_balance_type: "receivable" | "payable";
  current_balance_minor: number;
  notes: string | null;
  is_archived: boolean;
  created_at: string;
}

export interface ProductRecord {
  id: string;
  business_id: string;
  category_id: string | null;
  name: string;
  sku: string | null;
  barcode: string | null;
  unit: string;
  purchase_price_minor: number;
  selling_price_minor: number;
  wholesale_price_minor: number | null;
  mrp_minor: number | null;
  tax_rate_bps: number;
  current_stock: number;
  min_stock_threshold: number;
  track_inventory: boolean;
  is_archived: boolean;
  created_at: string;
}

export interface SaleRecord {
  id: string;
  business_id: string;
  party_id: string | null;
  invoice_number: string;
  sale_type: "invoice" | "return" | "quotation";
  status: "draft" | "paid" | "partial" | "unpaid" | "returned" | "cancelled";
  subtotal_minor: number;
  discount_minor: number;
  tax_minor: number;
  total_minor: number;
  paid_minor: number;
  due_minor: number;
  payment_method: string | null;
  account_id: string | null;
  issued_at: string;
  due_date: string | null;
  notes: string | null;
  parties?: { name: string; phone: string | null } | null;
}

export interface PurchaseRecord {
  id: string;
  business_id: string;
  party_id: string | null;
  bill_number: string;
  purchase_type: "bill" | "return";
  status: "paid" | "partial" | "unpaid" | "returned" | "cancelled";
  subtotal_minor: number;
  discount_minor: number;
  tax_minor: number;
  total_minor: number;
  paid_minor: number;
  due_minor: number;
  payment_method: string | null;
  account_id: string | null;
  billed_at: string;
  due_date: string | null;
  notes: string | null;
  parties?: { name: string; phone: string | null } | null;
}

export interface BusinessAccountRecord {
  id: string;
  business_id: string;
  name: string;
  account_type: "cash" | "bank" | "wallet";
  bank_name: string | null;
  account_number: string | null;
  opening_balance_minor: number;
  current_balance_minor: number;
  is_default: boolean;
  is_archived: boolean;
}

export interface BusinessExpenseRecord {
  id: string;
  business_id: string;
  category_id: string | null;
  account_id: string | null;
  title: string;
  amount_minor: number;
  payment_method: string;
  vendor_name: string | null;
  reference_number: string | null;
  occurred_at: string;
  notes: string | null;
  expense_categories?: { name: string; color: string } | null;
}
