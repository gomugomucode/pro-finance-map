-- ============================================================
-- KhataFlow Business Platform Migration (v7)
-- Multi-tenant SME bookkeeping, invoicing, inventory, khata,
-- banking, RBAC, documents, notifications & audit trails.
-- All monetary values stored in integer minor units (bigint).
-- ============================================================

-- ============ 1. BUSINESSES & SETTINGS ============
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  slug text not null,
  business_type text not null default 'retail',
  phone text,
  email text,
  address text,
  tax_id text,
  logo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, slug)
);
create index if not exists businesses_owner_idx on public.businesses(owner_id);

create table if not exists public.business_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  currency text not null default 'NPR',
  tax_label text not null default 'VAT',
  default_tax_rate_bps integer not null default 1300 check (default_tax_rate_bps >= 0 and default_tax_rate_bps <= 10000),
  invoice_prefix text not null default 'INV-',
  next_invoice_number integer not null default 1001,
  purchase_prefix text not null default 'PUR-',
  next_purchase_number integer not null default 1001,
  fiscal_year_start_month smallint not null default 4 check (fiscal_year_start_month between 1 and 12),
  date_format text not null default 'YYYY-MM-DD',
  allow_negative_stock boolean not null default false,
  invoice_footer_note text default 'Thank you for your business!',
  show_platform_branding boolean not null default true,
  notification_prefs jsonb not null default '{"low_stock": true, "payment_due": true, "email_provider": "unconfigured", "sms_provider": "unconfigured", "whatsapp_provider": "unconfigured"}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ============ 2. ROLES, PERMISSIONS & MEMBERS ============
create table if not exists public.permissions (
  code text primary key,
  module text not null,
  description text not null
);

insert into public.permissions (code, module, description) values
  ('dashboard:view', 'dashboard', 'View business dashboard overview'),
  ('profits:view', 'reports', 'View profit margins, cost prices, and P&L'),
  ('sales:read', 'sales', 'View sales invoices and returns'),
  ('sales:write', 'sales', 'Create and edit sales invoices'),
  ('sales:return', 'sales', 'Process sales returns and cancellations'),
  ('purchases:read', 'purchases', 'View purchase bills and returns'),
  ('purchases:write', 'purchases', 'Create purchases and purchase returns'),
  ('expenses:read', 'expenses', 'View business expenses'),
  ('expenses:write', 'expenses', 'Record and manage expenses'),
  ('parties:read', 'parties', 'View customers, suppliers, and ledgers'),
  ('parties:write', 'parties', 'Create parties and record payments'),
  ('inventory:read', 'inventory', 'View products and stock levels'),
  ('inventory:write', 'inventory', 'Manage products and adjust stock'),
  ('accounts:read', 'accounts', 'View cash and bank accounts'),
  ('accounts:write', 'accounts', 'Create accounts and record transfers'),
  ('reports:view', 'reports', 'View financial and operational reports'),
  ('reports:export', 'reports', 'Export reports to PDF and CSV'),
  ('documents:manage', 'documents', 'Upload and organize receipts and bills'),
  ('staff:manage', 'staff', 'Invite staff, assign roles, and view activity logs'),
  ('notifications:manage', 'notifications', 'Manage alerts and payment reminders'),
  ('settings:manage', 'settings', 'Update business profile, tax, and invoice settings')
on conflict (code) do nothing;

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete cascade,
  key text not null,
  name text not null,
  description text,
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists roles_system_key_uidx on public.roles(key) where business_id is null;
create unique index if not exists roles_biz_key_uidx on public.roles(business_id, key) where business_id is not null;

create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_code text not null references public.permissions(code) on delete cascade,
  primary key (role_id, permission_code)
);

-- Seed system roles
with inserted_roles as (
  insert into public.roles (business_id, key, name, description, is_system) values
    (null, 'owner', 'Owner', 'Full administrative control over business, financials, and staff', true),
    (null, 'manager', 'Manager', 'Day-to-day operations across sales, purchases, inventory, and parties', true),
    (null, 'cashier', 'Cashier', 'Point-of-sale billing, customer payments, and basic stock lookup', true),
    (null, 'accountant', 'Accountant', 'Read-only financials, expenses, accounts, and report exports', true)
  on conflict do nothing
  returning id, key
)
insert into public.role_permissions (role_id, permission_code)
select r.id, p.code
from public.roles r
join public.permissions p on (
  r.key = 'owner'
  or (r.key = 'manager' and p.code not in ('staff:manage', 'settings:manage'))
  or (r.key = 'cashier' and p.code in ('dashboard:view', 'sales:read', 'sales:write', 'parties:read', 'parties:write', 'inventory:read', 'expenses:write', 'documents:manage'))
  or (r.key = 'accountant' and p.code in ('dashboard:view', 'profits:view', 'sales:read', 'purchases:read', 'expenses:read', 'expenses:write', 'parties:read', 'inventory:read', 'accounts:read', 'reports:view', 'reports:export', 'documents:manage'))
)
where r.business_id is null
on conflict do nothing;

create table if not exists public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  invited_email text not null,
  display_name text,
  role_id uuid not null references public.roles(id),
  status text not null default 'active' check (status in ('active', 'invited', 'disabled')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, invited_email)
);
create index if not exists business_members_user_idx on public.business_members(user_id);
create index if not exists business_members_biz_idx on public.business_members(business_id);

-- ============ 3. SECURITY HELPERS ============
create or replace function public.is_business_member(_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.businesses b
    where b.id = _business_id and b.owner_id = auth.uid()
  ) or exists (
    select 1 from public.business_members bm
    where bm.business_id = _business_id
      and bm.user_id = auth.uid()
      and bm.status = 'active'
  );
$$;

create or replace function public.has_business_permission(_business_id uuid, _perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.businesses b
    where b.id = _business_id and b.owner_id = auth.uid()
  ) or exists (
    select 1
    from public.business_members bm
    join public.role_permissions rp on rp.role_id = bm.role_id
    where bm.business_id = _business_id
      and bm.user_id = auth.uid()
      and bm.status = 'active'
      and rp.permission_code = _perm
  );
$$;

-- ============ 4. PARTIES (CUSTOMERS & SUPPLIERS) & LEDGERS ============
create table if not exists public.parties (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  type text not null check (type in ('customer', 'supplier', 'both')),
  category_name text,
  name text not null,
  phone text,
  email text,
  address text,
  tax_number text,
  opening_balance_minor bigint not null default 0,
  opening_balance_type text not null default 'receivable' check (opening_balance_type in ('receivable', 'payable')),
  -- Signed balance: positive = customer owes business (receivable), negative = business owes supplier (payable)
  current_balance_minor bigint not null default 0,
  notes text,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists parties_biz_idx on public.parties(business_id, type);

create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  party_id uuid not null references public.parties(id) on delete cascade,
  entry_type text not null check (entry_type in ('opening', 'sale', 'sale_return', 'purchase', 'purchase_return', 'payment_in', 'payment_out', 'adjustment')),
  reference_id uuid,
  reference_number text,
  debit_minor bigint not null default 0 check (debit_minor >= 0),
  credit_minor bigint not null default 0 check (credit_minor >= 0),
  running_balance_minor bigint not null default 0,
  occurred_at timestamptz not null default now(),
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ledger_entries_party_idx on public.ledger_entries(party_id, occurred_at desc);
create index if not exists ledger_entries_biz_idx on public.ledger_entries(business_id, occurred_at desc);

-- ============ 5. INVENTORY: CATEGORIES, WAREHOUSES, PRODUCTS, MOVEMENTS ============
create table if not exists public.product_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  unique (business_id, name)
);

create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  location text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (business_id, name)
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  category_id uuid references public.product_categories(id) on delete set null,
  name text not null,
  sku text,
  barcode text,
  unit text not null default 'pcs',
  purchase_price_minor bigint not null default 0 check (purchase_price_minor >= 0),
  selling_price_minor bigint not null default 0 check (selling_price_minor >= 0),
  wholesale_price_minor bigint check (wholesale_price_minor is null or wholesale_price_minor >= 0),
  mrp_minor bigint check (mrp_minor is null or mrp_minor >= 0),
  tax_rate_bps integer not null default 0 check (tax_rate_bps >= 0 and tax_rate_bps <= 10000),
  current_stock numeric(14,3) not null default 0,
  min_stock_threshold numeric(14,3) not null default 5,
  track_inventory boolean not null default true,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_biz_idx on public.products(business_id);
create unique index if not exists products_biz_sku_uidx on public.products(business_id, sku) where sku is not null and sku <> '';
create unique index if not exists products_biz_barcode_uidx on public.products(business_id, barcode) where barcode is not null and barcode <> '';

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  warehouse_id uuid references public.warehouses(id) on delete set null,
  movement_type text not null check (movement_type in ('opening', 'purchase_in', 'sale_out', 'sale_return_in', 'purchase_return_out', 'adjustment_in', 'adjustment_out')),
  quantity numeric(14,3) not null check (quantity > 0),
  unit_cost_minor bigint not null default 0,
  reference_type text,
  reference_id uuid,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists stock_movements_product_idx on public.stock_movements(product_id, created_at desc);
create index if not exists stock_movements_biz_idx on public.stock_movements(business_id, created_at desc);

-- ============ 6. BUSINESS ACCOUNTS & TRANSACTIONS ============
create table if not exists public.business_accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  account_type text not null check (account_type in ('cash', 'bank', 'wallet')),
  bank_name text,
  account_number text,
  opening_balance_minor bigint not null default 0,
  current_balance_minor bigint not null default 0,
  is_default boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists business_accounts_biz_idx on public.business_accounts(business_id);

create table if not exists public.account_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  account_id uuid not null references public.business_accounts(id) on delete cascade,
  to_account_id uuid references public.business_accounts(id) on delete set null,
  tx_type text not null check (tx_type in ('opening', 'inflow', 'outflow', 'transfer_out', 'transfer_in')),
  amount_minor bigint not null check (amount_minor >= 0),
  reference_type text,
  reference_id uuid,
  note text,
  reconciled boolean not null default false,
  occurred_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists account_tx_biz_idx on public.account_transactions(business_id, occurred_at desc);
create index if not exists account_tx_acc_idx on public.account_transactions(account_id, occurred_at desc);

-- ============ 7. SALES, INVOICES, PURCHASES & EXPENSES ============
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  party_id uuid references public.parties(id) on delete set null,
  invoice_number text not null,
  sale_type text not null default 'invoice' check (sale_type in ('invoice', 'return', 'quotation')),
  status text not null default 'unpaid' check (status in ('draft', 'paid', 'partial', 'unpaid', 'returned', 'cancelled')),
  parent_sale_id uuid references public.sales(id) on delete set null,
  subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  total_minor bigint not null default 0 check (total_minor >= 0),
  paid_minor bigint not null default 0 check (paid_minor >= 0),
  due_minor bigint not null default 0 check (due_minor >= 0),
  payment_method text,
  account_id uuid references public.business_accounts(id) on delete set null,
  issued_at timestamptz not null default now(),
  due_date date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, invoice_number)
);
create index if not exists sales_biz_idx on public.sales(business_id, issued_at desc);

create table if not exists public.sales_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  item_name text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  cost_price_minor bigint not null default 0 check (cost_price_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  tax_rate_bps integer not null default 0,
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  line_total_minor bigint not null check (line_total_minor >= 0)
);
create index if not exists sales_items_sale_idx on public.sales_items(sale_id);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sale_id uuid not null unique references public.sales(id) on delete cascade,
  invoice_number text not null,
  template_style text not null default 'classic',
  snapshot_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  party_id uuid references public.parties(id) on delete set null,
  bill_number text not null,
  purchase_type text not null default 'bill' check (purchase_type in ('bill', 'return')),
  status text not null default 'unpaid' check (status in ('paid', 'partial', 'unpaid', 'returned', 'cancelled')),
  parent_purchase_id uuid references public.purchases(id) on delete set null,
  subtotal_minor bigint not null default 0 check (subtotal_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  total_minor bigint not null default 0 check (total_minor >= 0),
  paid_minor bigint not null default 0 check (paid_minor >= 0),
  due_minor bigint not null default 0 check (due_minor >= 0),
  payment_method text,
  account_id uuid references public.business_accounts(id) on delete set null,
  billed_at timestamptz not null default now(),
  due_date date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, bill_number)
);
create index if not exists purchases_biz_idx on public.purchases(business_id, billed_at desc);

create table if not exists public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  item_name text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_cost_minor bigint not null check (unit_cost_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  tax_rate_bps integer not null default 0,
  tax_minor bigint not null default 0 check (tax_minor >= 0),
  line_total_minor bigint not null check (line_total_minor >= 0)
);
create index if not exists purchase_items_purchase_idx on public.purchase_items(purchase_id);

create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  color text not null default '#3ab98d',
  created_at timestamptz not null default now(),
  unique (business_id, name)
);

create table if not exists public.business_expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  category_id uuid references public.expense_categories(id) on delete set null,
  account_id uuid references public.business_accounts(id) on delete set null,
  title text not null,
  amount_minor bigint not null check (amount_minor > 0),
  payment_method text not null default 'cash',
  vendor_name text,
  reference_number text,
  occurred_at timestamptz not null default now(),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists business_expenses_biz_idx on public.business_expenses(business_id, occurred_at desc);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  party_id uuid not null references public.parties(id) on delete cascade,
  account_id uuid references public.business_accounts(id) on delete set null,
  direction text not null check (direction in ('in', 'out')),
  sale_id uuid references public.sales(id) on delete set null,
  purchase_id uuid references public.purchases(id) on delete set null,
  amount_minor bigint not null check (amount_minor > 0),
  payment_method text not null default 'cash',
  reference_number text,
  paid_at timestamptz not null default now(),
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists payments_biz_idx on public.payments(business_id, paid_at desc);

-- ============ 8. ATTACHMENTS, NOTIFICATIONS & ACTIVITY LOGS ============
create table if not exists public.business_attachments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  entity_type text not null check (entity_type in ('sale', 'purchase', 'expense', 'payment', 'general')),
  entity_id uuid,
  file_name text not null,
  storage_path text not null,
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0),
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists business_attachments_biz_idx on public.business_attachments(business_id, created_at desc);

create table if not exists public.business_notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  recipient_user_id uuid references auth.users(id) on delete cascade,
  type text not null check (type in ('low_stock', 'payment_due', 'payment_reminder', 'system')),
  channel text not null default 'in_app' check (channel in ('in_app', 'email', 'sms', 'whatsapp')),
  delivery_status text not null default 'delivered' check (delivery_status in ('delivered', 'queued', 'not_configured', 'failed')),
  title text not null,
  body text not null,
  entity_type text,
  entity_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists business_notifications_biz_idx on public.business_notifications(business_id, created_at desc);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activity_logs_biz_idx on public.activity_logs(business_id, created_at desc);

-- ============ 9. ROW LEVEL SECURITY & GRANTS ============
do $$
declare tbl text;
begin
  foreach tbl in array array[
    'businesses', 'business_settings', 'roles', 'permissions', 'role_permissions',
    'business_members', 'parties', 'ledger_entries', 'product_categories', 'warehouses',
    'products', 'stock_movements', 'business_accounts', 'account_transactions',
    'sales', 'sales_items', 'invoices', 'purchases', 'purchase_items',
    'expense_categories', 'business_expenses', 'payments',
    'business_attachments', 'business_notifications', 'activity_logs'
  ] loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated;', tbl);
    execute format('grant all on public.%I to service_role;', tbl);
  end loop;
end $$;

create policy "biz read" on public.businesses for select using (public.is_business_member(id));
create policy "biz insert" on public.businesses for insert with check (auth.uid() = owner_id);
create policy "biz update" on public.businesses for update using (public.has_business_permission(id, 'settings:manage'));
create policy "biz delete" on public.businesses for delete using (auth.uid() = owner_id);

create policy "settings read" on public.business_settings for select using (public.is_business_member(business_id));
create policy "settings write" on public.business_settings for all
  using (public.has_business_permission(business_id, 'settings:manage'))
  with check (public.has_business_permission(business_id, 'settings:manage'));

create policy "permissions read" on public.permissions for select using (true);
create policy "roles read" on public.roles for select using (business_id is null or public.is_business_member(business_id));
create policy "roles write" on public.roles for all
  using (business_id is not null and public.has_business_permission(business_id, 'staff:manage'))
  with check (business_id is not null and public.has_business_permission(business_id, 'staff:manage'));
create policy "role_perms read" on public.role_permissions for select using (true);

create policy "members read" on public.business_members for select
  using (public.is_business_member(business_id) or user_id = auth.uid());
create policy "members write" on public.business_members for all
  using (public.has_business_permission(business_id, 'staff:manage'))
  with check (public.has_business_permission(business_id, 'staff:manage'));

create policy "parties read" on public.parties for select using (public.has_business_permission(business_id, 'parties:read'));
create policy "parties write" on public.parties for all
  using (public.has_business_permission(business_id, 'parties:write'))
  with check (public.has_business_permission(business_id, 'parties:write'));

create policy "ledger read" on public.ledger_entries for select using (public.has_business_permission(business_id, 'parties:read'));
create policy "ledger write" on public.ledger_entries for insert with check (public.has_business_permission(business_id, 'parties:write'));

create policy "prod_cat read" on public.product_categories for select using (public.has_business_permission(business_id, 'inventory:read'));
create policy "prod_cat write" on public.product_categories for all
  using (public.has_business_permission(business_id, 'inventory:write'))
  with check (public.has_business_permission(business_id, 'inventory:write'));

create policy "warehouses read" on public.warehouses for select using (public.is_business_member(business_id));
create policy "warehouses write" on public.warehouses for all
  using (public.has_business_permission(business_id, 'inventory:write'))
  with check (public.has_business_permission(business_id, 'inventory:write'));

create policy "products read" on public.products for select using (public.has_business_permission(business_id, 'inventory:read'));
create policy "products write" on public.products for all
  using (public.has_business_permission(business_id, 'inventory:write'))
  with check (public.has_business_permission(business_id, 'inventory:write'));

create policy "stock_mov read" on public.stock_movements for select using (public.has_business_permission(business_id, 'inventory:read'));
create policy "stock_mov write" on public.stock_movements for insert with check (public.has_business_permission(business_id, 'inventory:write'));

create policy "biz_acc read" on public.business_accounts for select using (public.is_business_member(business_id));
create policy "biz_acc write" on public.business_accounts for all
  using (public.has_business_permission(business_id, 'accounts:write'))
  with check (public.has_business_permission(business_id, 'accounts:write'));

create policy "acc_tx read" on public.account_transactions for select using (public.has_business_permission(business_id, 'accounts:read'));
create policy "acc_tx write" on public.account_transactions for all
  using (public.has_business_permission(business_id, 'accounts:write'))
  with check (public.has_business_permission(business_id, 'accounts:write'));

create policy "sales read" on public.sales for select using (public.has_business_permission(business_id, 'sales:read'));
create policy "sales write" on public.sales for all
  using (public.has_business_permission(business_id, 'sales:write'))
  with check (public.has_business_permission(business_id, 'sales:write'));

create policy "sales_items read" on public.sales_items for select
  using (exists (select 1 from public.sales s where s.id = sale_id and public.has_business_permission(s.business_id, 'sales:read')));
create policy "sales_items write" on public.sales_items for all
  using (exists (select 1 from public.sales s where s.id = sale_id and public.has_business_permission(s.business_id, 'sales:write')))
  with check (exists (select 1 from public.sales s where s.id = sale_id and public.has_business_permission(s.business_id, 'sales:write')));

create policy "invoices read" on public.invoices for select using (public.has_business_permission(business_id, 'sales:read'));
create policy "invoices write" on public.invoices for all
  using (public.has_business_permission(business_id, 'sales:write'))
  with check (public.has_business_permission(business_id, 'sales:write'));

create policy "purchases read" on public.purchases for select using (public.has_business_permission(business_id, 'purchases:read'));
create policy "purchases write" on public.purchases for all
  using (public.has_business_permission(business_id, 'purchases:write'))
  with check (public.has_business_permission(business_id, 'purchases:write'));

create policy "purchase_items read" on public.purchase_items for select
  using (exists (select 1 from public.purchases p where p.id = purchase_id and public.has_business_permission(p.business_id, 'purchases:read')));
create policy "purchase_items write" on public.purchase_items for all
  using (exists (select 1 from public.purchases p where p.id = purchase_id and public.has_business_permission(p.business_id, 'purchases:write')))
  with check (exists (select 1 from public.purchases p where p.id = purchase_id and public.has_business_permission(p.business_id, 'purchases:write')));

create policy "exp_cat read" on public.expense_categories for select using (public.is_business_member(business_id));
create policy "exp_cat write" on public.expense_categories for all
  using (public.has_business_permission(business_id, 'expenses:write'))
  with check (public.has_business_permission(business_id, 'expenses:write'));

create policy "expenses read" on public.business_expenses for select using (public.has_business_permission(business_id, 'expenses:read'));
create policy "expenses write" on public.business_expenses for all
  using (public.has_business_permission(business_id, 'expenses:write'))
  with check (public.has_business_permission(business_id, 'expenses:write'));

create policy "payments read" on public.payments for select using (public.has_business_permission(business_id, 'parties:read'));
create policy "payments write" on public.payments for all
  using (public.has_business_permission(business_id, 'parties:write'))
  with check (public.has_business_permission(business_id, 'parties:write'));

create policy "attachments read" on public.business_attachments for select using (public.is_business_member(business_id));
create policy "attachments write" on public.business_attachments for all
  using (public.has_business_permission(business_id, 'documents:manage'))
  with check (public.has_business_permission(business_id, 'documents:manage'));

create policy "notifications read" on public.business_notifications for select using (public.is_business_member(business_id));
create policy "notifications write" on public.business_notifications for all
  using (public.is_business_member(business_id))
  with check (public.is_business_member(business_id));

create policy "activity read" on public.activity_logs for select using (public.has_business_permission(business_id, 'staff:manage'));
create policy "activity insert" on public.activity_logs for insert with check (public.is_business_member(business_id));

-- ============ 10. ATOMIC TRANSACTIONAL RPCs ============
create or replace function public.create_business_with_defaults(
  _name text,
  _business_type text default 'retail',
  _currency text default 'NPR',
  _phone text default null,
  _address text default null,
  _tax_id text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_biz_id uuid;
  v_owner_role_id uuid;
  v_slug text;
begin
  if v_uid is null then raise exception 'Unauthorized'; end if;
  v_slug := lower(regexp_replace(_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(gen_random_uuid()::text, 1, 6);

  insert into public.businesses (owner_id, name, slug, business_type, phone, address, tax_id)
  values (v_uid, _name, v_slug, _business_type, _phone, _address, _tax_id)
  returning id into v_biz_id;

  insert into public.business_settings (business_id, currency) values (v_biz_id, _currency);

  select id into v_owner_role_id from public.roles where business_id is null and key = 'owner' limit 1;
  insert into public.business_members (business_id, user_id, invited_email, display_name, role_id, status, invited_by)
  values (v_biz_id, v_uid, coalesce((select email from auth.users where id = v_uid), 'owner@local'), 'Owner', v_owner_role_id, 'active', v_uid);

  insert into public.warehouses (business_id, name, is_default) values (v_biz_id, 'Main Store', true);

  insert into public.business_accounts (business_id, name, account_type, is_default) values
    (v_biz_id, 'Cash in Hand', 'cash', true),
    (v_biz_id, 'Primary Bank Account', 'bank', false);

  insert into public.expense_categories (business_id, name, color) values
    (v_biz_id, 'Rent & Utilities', '#3b82f6'),
    (v_biz_id, 'Staff Salaries', '#8b5cf6'),
    (v_biz_id, 'Transport & Delivery', '#f59e0b'),
    (v_biz_id, 'Office & Supplies', '#10b981'),
    (v_biz_id, 'Marketing', '#ec4899');

  insert into public.product_categories (business_id, name) values
    (v_biz_id, 'General'),
    (v_biz_id, 'Groceries'),
    (v_biz_id, 'Electronics');

  insert into public.activity_logs (business_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (v_biz_id, v_uid, 'business.created', 'business', v_biz_id, jsonb_build_object('name', _name));

  return v_biz_id;
end $$;

create or replace function public.record_business_sale(
  _business_id uuid,
  _party_id uuid,
  _items jsonb,
  _discount_minor bigint default 0,
  _paid_minor bigint default 0,
  _payment_method text default 'cash',
  _account_id uuid default null,
  _issued_at timestamptz default now(),
  _due_date date default null,
  _notes text default null,
  _sale_type text default 'invoice'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_settings public.business_settings%rowtype;
  v_inv_no text;
  v_sale_id uuid;
  v_item jsonb;
  v_prod public.products%rowtype;
  v_qty numeric(14,3);
  v_unit_price bigint;
  v_item_disc bigint;
  v_tax_bps integer;
  v_line_base bigint;
  v_line_tax bigint;
  v_line_total bigint;
  v_subtotal bigint := 0;
  v_tax_total bigint := 0;
  v_total bigint := 0;
  v_due bigint := 0;
  v_status text;
  v_party_bal bigint;
begin
  if not public.has_business_permission(_business_id, 'sales:write') then
    raise exception 'Forbidden: missing sales:write permission';
  end if;

  select * into v_settings from public.business_settings where business_id = _business_id for update;
  v_inv_no := v_settings.invoice_prefix || v_settings.next_invoice_number::text;
  update public.business_settings set next_invoice_number = next_invoice_number + 1 where business_id = _business_id;

  insert into public.sales (
    business_id, party_id, invoice_number, sale_type, status,
    payment_method, account_id, issued_at, due_date, notes, created_by
  ) values (
    _business_id, _party_id, v_inv_no, _sale_type, 'draft',
    _payment_method, _account_id, _issued_at, _due_date, _notes, v_uid
  ) returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(_items) loop
    v_qty := (v_item->>'quantity')::numeric(14,3);
    if v_qty <= 0 then raise exception 'Quantity must be positive'; end if;

    v_unit_price := coalesce((v_item->>'unit_price_minor')::bigint, 0);
    v_item_disc := coalesce((v_item->>'discount_minor')::bigint, 0);
    v_tax_bps := coalesce((v_item->>'tax_rate_bps')::integer, 0);
    v_line_base := greatest(0, round(v_qty * v_unit_price)::bigint - v_item_disc);
    v_line_tax := round((v_line_base * v_tax_bps)::numeric / 10000.0)::bigint;
    v_line_total := v_line_base + v_line_tax;

    v_subtotal := v_subtotal + v_line_base;
    v_tax_total := v_tax_total + v_line_tax;

    if (v_item->>'product_id') is not null and (v_item->>'product_id') <> '' then
      select * into v_prod from public.products where id = (v_item->>'product_id')::uuid and business_id = _business_id for update;
      if not found then raise exception 'Product not found in business'; end if;

      if _sale_type = 'invoice' and v_prod.track_inventory then
        if not v_settings.allow_negative_stock and v_prod.current_stock < v_qty then
          raise exception 'Insufficient stock for product %', v_prod.name;
        end if;
        update public.products set current_stock = current_stock - v_qty, updated_at = now() where id = v_prod.id;
        insert into public.stock_movements (business_id, product_id, movement_type, quantity, unit_cost_minor, reference_type, reference_id, note, created_by)
        values (_business_id, v_prod.id, 'sale_out', v_qty, v_prod.purchase_price_minor, 'sale', v_sale_id, 'Invoice ' || v_inv_no, v_uid);

        if (v_prod.current_stock - v_qty) <= v_prod.min_stock_threshold then
          insert into public.business_notifications (business_id, recipient_user_id, type, channel, delivery_status, title, body, entity_type, entity_id)
          values (_business_id, v_uid, 'low_stock', 'in_app', 'delivered', 'Low Stock: ' || v_prod.name, 'Remaining stock is ' || (v_prod.current_stock - v_qty)::text || ' ' || v_prod.unit, 'product', v_prod.id);
        end if;
      end if;

      insert into public.sales_items (sale_id, product_id, item_name, quantity, unit_price_minor, cost_price_minor, discount_minor, tax_rate_bps, tax_minor, line_total_minor)
      values (v_sale_id, v_prod.id, coalesce(v_item->>'item_name', v_prod.name), v_qty, v_unit_price, v_prod.purchase_price_minor, v_item_disc, v_tax_bps, v_line_tax, v_line_total);
    else
      insert into public.sales_items (sale_id, item_name, quantity, unit_price_minor, cost_price_minor, discount_minor, tax_rate_bps, tax_minor, line_total_minor)
      values (v_sale_id, v_item->>'item_name', v_qty, v_unit_price, 0, v_item_disc, v_tax_bps, v_line_tax, v_line_total);
    end if;
  end loop;

  v_total := greatest(0, v_subtotal - coalesce(_discount_minor, 0) + v_tax_total);
  if _paid_minor > v_total then raise exception 'Paid amount cannot exceed invoice total'; end if;
  v_due := v_total - _paid_minor;

  if _sale_type = 'quotation' then
    v_status := 'draft';
  elsif v_due = 0 then
    v_status := 'paid';
  elsif _paid_minor > 0 then
    v_status := 'partial';
  else
    v_status := 'unpaid';
  end if;

  update public.sales
  set subtotal_minor = v_subtotal,
      discount_minor = coalesce(_discount_minor, 0),
      tax_minor = v_tax_total,
      total_minor = v_total,
      paid_minor = _paid_minor,
      due_minor = v_due,
      status = v_status
  where id = v_sale_id;

  if _sale_type = 'invoice' then
    if _party_id is not null then
      select current_balance_minor into v_party_bal from public.parties where id = _party_id and business_id = _business_id for update;
      v_party_bal := v_party_bal + v_total;
      update public.parties set current_balance_minor = v_party_bal, updated_at = now() where id = _party_id;
      insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
      values (_business_id, _party_id, 'sale', v_sale_id, v_inv_no, v_total, 0, v_party_bal, _issued_at, 'Sale Invoice ' || v_inv_no, v_uid);

      if _paid_minor > 0 then
        v_party_bal := v_party_bal - _paid_minor;
        update public.parties set current_balance_minor = v_party_bal, updated_at = now() where id = _party_id;
        insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
        values (_business_id, _party_id, 'payment_in', v_sale_id, v_inv_no, 0, _paid_minor, v_party_bal, _issued_at, 'Payment for ' || v_inv_no, v_uid);
      end if;
    end if;

    if _paid_minor > 0 and _account_id is not null then
      update public.business_accounts set current_balance_minor = current_balance_minor + _paid_minor, updated_at = now() where id = _account_id and business_id = _business_id;
      insert into public.account_transactions (business_id, account_id, tx_type, amount_minor, reference_type, reference_id, note, occurred_at, created_by)
      values (_business_id, _account_id, 'inflow', _paid_minor, 'sale', v_sale_id, 'Sale ' || v_inv_no, _issued_at, v_uid);
    end if;
  end if;

  insert into public.activity_logs (business_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (_business_id, v_uid, 'sale.created', 'sale', v_sale_id, jsonb_build_object('invoice_number', v_inv_no, 'total_minor', v_total, 'paid_minor', _paid_minor));

  return v_sale_id;
end $$;

create or replace function public.record_sale_return(_business_id uuid, _sale_id uuid, _note text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_orig public.sales%rowtype;
  v_item record;
  v_party_bal bigint;
begin
  if not public.has_business_permission(_business_id, 'sales:return') then
    raise exception 'Forbidden: missing sales:return permission';
  end if;

  select * into v_orig from public.sales where id = _sale_id and business_id = _business_id for update;
  if not found then raise exception 'Sale not found'; end if;
  if v_orig.status in ('returned', 'cancelled') then raise exception 'Sale already returned or cancelled'; end if;

  update public.sales set status = 'returned', updated_at = now() where id = _sale_id;

  for v_item in select * from public.sales_items where sale_id = _sale_id loop
    if v_item.product_id is not null then
      update public.products set current_stock = current_stock + v_item.quantity, updated_at = now() where id = v_item.product_id;
      insert into public.stock_movements (business_id, product_id, movement_type, quantity, unit_cost_minor, reference_type, reference_id, note, created_by)
      values (_business_id, v_item.product_id, 'sale_return_in', v_item.quantity, v_item.cost_price_minor, 'sale_return', _sale_id, coalesce(_note, 'Return for ' || v_orig.invoice_number), v_uid);
    end if;
  end loop;

  if v_orig.party_id is not null then
    select current_balance_minor into v_party_bal from public.parties where id = v_orig.party_id for update;
    v_party_bal := v_party_bal - v_orig.total_minor + v_orig.paid_minor;
    update public.parties set current_balance_minor = v_party_bal, updated_at = now() where id = v_orig.party_id;
    insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
    values (_business_id, v_orig.party_id, 'sale_return', _sale_id, v_orig.invoice_number, v_orig.paid_minor, v_orig.total_minor, v_party_bal, now(), coalesce(_note, 'Sales Return ' || v_orig.invoice_number), v_uid);
  end if;

  if v_orig.paid_minor > 0 and v_orig.account_id is not null then
    update public.business_accounts set current_balance_minor = current_balance_minor - v_orig.paid_minor, updated_at = now() where id = v_orig.account_id;
    insert into public.account_transactions (business_id, account_id, tx_type, amount_minor, reference_type, reference_id, note, occurred_at, created_by)
    values (_business_id, v_orig.account_id, 'outflow', v_orig.paid_minor, 'sale_return', _sale_id, 'Refund ' || v_orig.invoice_number, now(), v_uid);
  end if;

  insert into public.activity_logs (business_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (_business_id, v_uid, 'sale.returned', 'sale', _sale_id, jsonb_build_object('invoice_number', v_orig.invoice_number));

  return _sale_id;
end $$;

create or replace function public.record_business_purchase(
  _business_id uuid,
  _party_id uuid,
  _items jsonb,
  _discount_minor bigint default 0,
  _paid_minor bigint default 0,
  _payment_method text default 'cash',
  _account_id uuid default null,
  _billed_at timestamptz default now(),
  _due_date date default null,
  _notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_settings public.business_settings%rowtype;
  v_bill_no text;
  v_pur_id uuid;
  v_item jsonb;
  v_prod public.products%rowtype;
  v_qty numeric(14,3);
  v_unit_cost bigint;
  v_item_disc bigint;
  v_tax_bps integer;
  v_line_base bigint;
  v_line_tax bigint;
  v_line_total bigint;
  v_subtotal bigint := 0;
  v_tax_total bigint := 0;
  v_total bigint := 0;
  v_due bigint := 0;
  v_status text;
  v_party_bal bigint;
begin
  if not public.has_business_permission(_business_id, 'purchases:write') then
    raise exception 'Forbidden: missing purchases:write permission';
  end if;

  select * into v_settings from public.business_settings where business_id = _business_id for update;
  v_bill_no := v_settings.purchase_prefix || v_settings.next_purchase_number::text;
  update public.business_settings set next_purchase_number = next_purchase_number + 1 where business_id = _business_id;

  insert into public.purchases (
    business_id, party_id, bill_number, status, payment_method, account_id, billed_at, due_date, notes, created_by
  ) values (
    _business_id, _party_id, v_bill_no, 'unpaid', _payment_method, _account_id, _billed_at, _due_date, _notes, v_uid
  ) returning id into v_pur_id;

  for v_item in select * from jsonb_array_elements(_items) loop
    v_qty := (v_item->>'quantity')::numeric(14,3);
    if v_qty <= 0 then raise exception 'Quantity must be positive'; end if;

    v_unit_cost := coalesce((v_item->>'unit_cost_minor')::bigint, 0);
    v_item_disc := coalesce((v_item->>'discount_minor')::bigint, 0);
    v_tax_bps := coalesce((v_item->>'tax_rate_bps')::integer, 0);
    v_line_base := greatest(0, round(v_qty * v_unit_cost)::bigint - v_item_disc);
    v_line_tax := round((v_line_base * v_tax_bps)::numeric / 10000.0)::bigint;
    v_line_total := v_line_base + v_line_tax;
    v_subtotal := v_subtotal + v_line_base;
    v_tax_total := v_tax_total + v_line_tax;

    if (v_item->>'product_id') is not null and (v_item->>'product_id') <> '' then
      select * into v_prod from public.products where id = (v_item->>'product_id')::uuid and business_id = _business_id for update;
      if not found then raise exception 'Product not found in business'; end if;

      update public.products
      set current_stock = current_stock + v_qty,
          purchase_price_minor = v_unit_cost,
          updated_at = now()
      where id = v_prod.id;

      insert into public.stock_movements (business_id, product_id, movement_type, quantity, unit_cost_minor, reference_type, reference_id, note, created_by)
      values (_business_id, v_prod.id, 'purchase_in', v_qty, v_unit_cost, 'purchase', v_pur_id, 'Bill ' || v_bill_no, v_uid);

      insert into public.purchase_items (purchase_id, product_id, item_name, quantity, unit_cost_minor, discount_minor, tax_rate_bps, tax_minor, line_total_minor)
      values (v_pur_id, v_prod.id, coalesce(v_item->>'item_name', v_prod.name), v_qty, v_unit_cost, v_item_disc, v_tax_bps, v_line_tax, v_line_total);
    else
      insert into public.purchase_items (purchase_id, item_name, quantity, unit_cost_minor, discount_minor, tax_rate_bps, tax_minor, line_total_minor)
      values (v_pur_id, v_item->>'item_name', v_qty, v_unit_cost, v_item_disc, v_tax_bps, v_line_tax, v_line_total);
    end if;
  end loop;

  v_total := greatest(0, v_subtotal - coalesce(_discount_minor, 0) + v_tax_total);
  if _paid_minor > v_total then raise exception 'Paid amount cannot exceed purchase total'; end if;
  v_due := v_total - _paid_minor;
  v_status := case when v_due = 0 then 'paid' when _paid_minor > 0 then 'partial' else 'unpaid' end;

  update public.purchases
  set subtotal_minor = v_subtotal,
      discount_minor = coalesce(_discount_minor, 0),
      tax_minor = v_tax_total,
      total_minor = v_total,
      paid_minor = _paid_minor,
      due_minor = v_due,
      status = v_status
  where id = v_pur_id;

  if _party_id is not null then
    select current_balance_minor into v_party_bal from public.parties where id = _party_id and business_id = _business_id for update;
    v_party_bal := v_party_bal - v_total;
    update public.parties set current_balance_minor = v_party_bal, updated_at = now() where id = _party_id;
    insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
    values (_business_id, _party_id, 'purchase', v_pur_id, v_bill_no, 0, v_total, v_party_bal, _billed_at, 'Purchase Bill ' || v_bill_no, v_uid);

    if _paid_minor > 0 then
      v_party_bal := v_party_bal + _paid_minor;
      update public.parties set current_balance_minor = v_party_bal, updated_at = now() where id = _party_id;
      insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
      values (_business_id, _party_id, 'payment_out', v_pur_id, v_bill_no, _paid_minor, 0, v_party_bal, _billed_at, 'Payment for ' || v_bill_no, v_uid);
    end if;
  end if;

  if _paid_minor > 0 and _account_id is not null then
    update public.business_accounts set current_balance_minor = current_balance_minor - _paid_minor, updated_at = now() where id = _account_id and business_id = _business_id;
    insert into public.account_transactions (business_id, account_id, tx_type, amount_minor, reference_type, reference_id, note, occurred_at, created_by)
    values (_business_id, _account_id, 'outflow', _paid_minor, 'purchase', v_pur_id, 'Purchase ' || v_bill_no, _billed_at, v_uid);
  end if;

  insert into public.activity_logs (business_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (_business_id, v_uid, 'purchase.created', 'purchase', v_pur_id, jsonb_build_object('bill_number', v_bill_no, 'total_minor', v_total));

  return v_pur_id;
end $$;

create or replace function public.record_party_payment(
  _business_id uuid,
  _party_id uuid,
  _direction text,
  _amount_minor bigint,
  _account_id uuid default null,
  _sale_id uuid default null,
  _purchase_id uuid default null,
  _payment_method text default 'cash',
  _reference_number text default null,
  _note text default null,
  _paid_at timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_pay_id uuid;
  v_bal bigint;
  v_sale public.sales%rowtype;
  v_pur public.purchases%rowtype;
begin
  if not public.has_business_permission(_business_id, 'parties:write') then
    raise exception 'Forbidden: missing parties:write permission';
  end if;
  if _amount_minor <= 0 then raise exception 'Amount must be positive'; end if;

  insert into public.payments (business_id, party_id, account_id, direction, sale_id, purchase_id, amount_minor, payment_method, reference_number, paid_at, note, created_by)
  values (_business_id, _party_id, _account_id, _direction, _sale_id, _purchase_id, _amount_minor, _payment_method, _reference_number, _paid_at, _note, v_uid)
  returning id into v_pay_id;

  select current_balance_minor into v_bal from public.parties where id = _party_id and business_id = _business_id for update;
  if _direction = 'in' then
    v_bal := v_bal - _amount_minor;
    update public.parties set current_balance_minor = v_bal, updated_at = now() where id = _party_id;
    insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
    values (_business_id, _party_id, 'payment_in', v_pay_id, _reference_number, 0, _amount_minor, v_bal, _paid_at, coalesce(_note, 'Payment received'), v_uid);
    if _account_id is not null then
      update public.business_accounts set current_balance_minor = current_balance_minor + _amount_minor, updated_at = now() where id = _account_id;
      insert into public.account_transactions (business_id, account_id, tx_type, amount_minor, reference_type, reference_id, note, occurred_at, created_by)
      values (_business_id, _account_id, 'inflow', _amount_minor, 'payment', v_pay_id, coalesce(_note, 'Customer payment'), _paid_at, v_uid);
    end if;
    if _sale_id is not null then
      select * into v_sale from public.sales where id = _sale_id for update;
      update public.sales
      set paid_minor = least(total_minor, paid_minor + _amount_minor),
          due_minor = greatest(0, due_minor - _amount_minor),
          status = case when due_minor - _amount_minor <= 0 then 'paid' else 'partial' end,
          updated_at = now()
      where id = _sale_id;
    end if;
  else
    v_bal := v_bal + _amount_minor;
    update public.parties set current_balance_minor = v_bal, updated_at = now() where id = _party_id;
    insert into public.ledger_entries (business_id, party_id, entry_type, reference_id, reference_number, debit_minor, credit_minor, running_balance_minor, occurred_at, note, created_by)
    values (_business_id, _party_id, 'payment_out', v_pay_id, _reference_number, _amount_minor, 0, v_bal, _paid_at, coalesce(_note, 'Payment paid'), v_uid);
    if _account_id is not null then
      update public.business_accounts set current_balance_minor = current_balance_minor - _amount_minor, updated_at = now() where id = _account_id;
      insert into public.account_transactions (business_id, account_id, tx_type, amount_minor, reference_type, reference_id, note, occurred_at, created_by)
      values (_business_id, _account_id, 'outflow', _amount_minor, 'payment', v_pay_id, coalesce(_note, 'Supplier payment'), _paid_at, v_uid);
    end if;
    if _purchase_id is not null then
      select * into v_pur from public.purchases where id = _purchase_id for update;
      update public.purchases
      set paid_minor = least(total_minor, paid_minor + _amount_minor),
          due_minor = greatest(0, due_minor - _amount_minor),
          status = case when due_minor - _amount_minor <= 0 then 'paid' else 'partial' end,
          updated_at = now()
      where id = _purchase_id;
    end if;
  end if;

  insert into public.activity_logs (business_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (_business_id, v_uid, 'payment.recorded', 'payment', v_pay_id, jsonb_build_object('direction', _direction, 'amount_minor', _amount_minor));

  return v_pay_id;
end $$;

create or replace function public.record_account_transfer(
  _business_id uuid,
  _from_account_id uuid,
  _to_account_id uuid,
  _amount_minor bigint,
  _note text default null,
  _occurred_at timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tx_id uuid;
begin
  if not public.has_business_permission(_business_id, 'accounts:write') then
    raise exception 'Forbidden: missing accounts:write permission';
  end if;
  if _from_account_id = _to_account_id then raise exception 'Source and destination accounts must differ'; end if;
  if _amount_minor <= 0 then raise exception 'Transfer amount must be positive'; end if;

  update public.business_accounts set current_balance_minor = current_balance_minor - _amount_minor, updated_at = now()
  where id = _from_account_id and business_id = _business_id;
  update public.business_accounts set current_balance_minor = current_balance_minor + _amount_minor, updated_at = now()
  where id = _to_account_id and business_id = _business_id;

  insert into public.account_transactions (business_id, account_id, to_account_id, tx_type, amount_minor, reference_type, note, occurred_at, created_by)
  values (_business_id, _from_account_id, _to_account_id, 'transfer_out', _amount_minor, 'transfer', coalesce(_note, 'Account transfer'), _occurred_at, v_uid)
  returning id into v_tx_id;

  insert into public.account_transactions (business_id, account_id, to_account_id, tx_type, amount_minor, reference_type, reference_id, note, occurred_at, created_by)
  values (_business_id, _to_account_id, _from_account_id, 'transfer_in', _amount_minor, 'transfer', v_tx_id, coalesce(_note, 'Account transfer'), _occurred_at, v_uid);

  insert into public.activity_logs (business_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (_business_id, v_uid, 'account.transfer', 'account_transaction', v_tx_id, jsonb_build_object('amount_minor', _amount_minor));

  return v_tx_id;
end $$;
