import { businessWriteInput } from "@/lib/business-write-sync";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  accountTransferInput,
  businessAccountInput,
  businessCreateInput,
  businessExpenseInput,
  businessSettingsInput,
  createPurchaseInput,
  createSaleInput,
  inviteStaffInput,
  partyInput,
  partyPaymentInput,
  productInput,
  stockAdjustmentInput,
} from "@/lib/business-schemas";
import { computeInventoryValuation, computeProfitAndLoss } from "@/lib/business-accounting";
import { BUSINESS_PERMISSIONS, BusinessPermission } from "@/lib/business-permissions";
import type {
  BusinessAccountRecord,
  BusinessExpenseRecord,
  BusinessRecord,
  BusinessSettingsRecord,
  PartyRecord,
  ProductRecord,
  PurchaseRecord,
  SaleRecord,
} from "@/types/business";
import { z } from "zod";
import { posSyncInput } from "@/lib/pos-sync";
import { parseInventoryCsv } from "@/lib/inventory-import";

// Helper until `supabase gen types` is refreshed against v7 migration tables
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = (supabase: unknown): any => supabase;

async function assertPermission(
  supabase: unknown,
  businessId: string,
  _userId: string,
  perm: BusinessPermission,
): Promise<void> {
  const client = db(supabase);
  const { data: allowed, error } = await client.rpc("has_business_permission", {
    _business_id: businessId,
    _perm: perm,
  });
  if (error || allowed !== true) throw new Error(`Forbidden: missing ${perm} permission.`);
}

async function resolveUserPermissions(
  supabase: unknown,
  businessId: string,
  userId: string,
): Promise<{ roleKey: string; roleName: string; permissions: string[] }> {
  const client = db(supabase);
  const { data: biz } = await client
    .from("businesses")
    .select("owner_id")
    .eq("id", businessId)
    .maybeSingle();
  if (biz?.owner_id === userId) {
    return {
      roleKey: "owner",
      roleName: "Owner",
      permissions: [...BUSINESS_PERMISSIONS],
    };
  }

  const { data: member } = await client
    .from("business_members")
    .select("status, roles(id, key, name)")
    .eq("business_id", businessId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!member || member.status !== "active" || !member.roles || member.roles.key === "owner") {
    return { roleKey: "none", roleName: "No Access", permissions: [] };
  }

  const { data: perms } = await client
    .from("role_permissions")
    .select("permission_code")
    .eq("role_id", member.roles.id);

  return {
    roleKey: member.roles.key,
    roleName: member.roles.name,
    permissions: (perms ?? [])
      .map((p: { permission_code: string }) => p.permission_code)
      .filter((p: string) => p !== "staff:manage"),
  };
}

async function saleCogs(client: any, businessId: string, sales: SaleRecord[], allowed: boolean) {
  const costs = new Map<string, number>();
  if (!allowed) return costs;
  for (let i = 0; i < sales.length; i += 500) {
    const { data, error } = await client.rpc("read_business_sale_cogs", {
      _business_id: businessId,
      _sale_ids: sales.slice(i, i + 500).map((s) => s.id),
    });
    if (error) throw new Error("Unable to read authorized sale costs.");
    for (const row of data ?? []) costs.set(row.sale_id, Number(row.cogs_minor));
  }
  return costs;
}

// ============ BUSINESSES & SETTINGS ============
export const listMyBusinesses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const client = db(context.supabase);
    const acceptance = await client.rpc("accept_business_staff_invitations");
    if (acceptance.error) throw new Error("Unable to verify staff invitations.");
    const { data, error } = await client
      .from("businesses")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as BusinessRecord[];
  });

export const createBusiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => businessCreateInput.parse(v))
  .handler(async ({ data, context }) => {
    const client = db(context.supabase);
    const { data: bizId, error } = await client.rpc("create_business_with_defaults", {
      _name: data.name,
      _business_type: data.business_type,
      _currency: data.currency,
      _phone: data.phone ?? null,
      _address: data.address ?? null,
      _tax_id: data.tax_id ?? null,
    });
    if (error) throw new Error(error.message);
    return { id: bizId as string };
  });

export const getBusinessContext = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const client = db(context.supabase);
    const { data: business, error } = await client
      .from("businesses")
      .select("*")
      .eq("id", data.business_id)
      .single();
    if (error || !business) throw new Error("Business not found or access denied.");

    const { data: settings } = await client
      .from("business_settings")
      .select("*")
      .eq("business_id", data.business_id)
      .single();

    const access = await resolveUserPermissions(context.supabase, data.business_id, context.userId);
    return {
      business: business as BusinessRecord,
      settings: (settings ?? null) as BusinessSettingsRecord | null,
      ...access,
    };
  });

// Operating-period control: DB policies and triggers are authoritative.
export const getBusinessPeriodControl = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z.object({ business_id: z.string().uuid(), history: z.boolean().optional() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const access = await resolveUserPermissions(context.supabase, data.business_id, context.userId);
    if (
      !access.permissions.includes("reports:view") &&
      !access.permissions.includes("settings:manage")
    )
      throw new Error("Forbidden: accounting period access.");
    const client = db(context.supabase);
    const { data: state, error } = await client
      .from("business_period_state")
      .select("business_id,closed_through,revision,updated_at")
      .eq("business_id", data.business_id)
      .single();
    if (error || !state)
      throw new Error("Accounting period controls are unavailable. Apply the migration first.");
    let history: import("@/lib/fiscal-lock").FiscalLockEvent[] = [];
    if (data.history && access.permissions.includes("settings:manage")) {
      const result = await client
        .from("business_period_events")
        .select("id,revision,action,previous_through,closed_through,reason,created_at")
        .eq("business_id", data.business_id)
        .order("revision", { ascending: false })
        .limit(25);
      if (result.error) throw new Error("Unable to read accounting lock history.");
      history = result.data ?? [];
    }
    return {
      state: state as import("@/lib/fiscal-lock").FiscalLockState,
      history,
      canManage: access.roleKey === "owner",
    };
  });

export const changeBusinessPeriodControl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        through: z.string().date().nullable(),
        expected_revision: z.number().int().nonnegative().max(2147483646),
        reason: z.string().trim().min(5).max(500),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const access = await resolveUserPermissions(context.supabase, data.business_id, context.userId);
    if (access.roleKey !== "owner")
      throw new Error("Forbidden: only the owner can change the accounting lock.");
    const { data: state, error } = await db(context.supabase).rpc("set_business_period_lock", {
      _business_id: data.business_id,
      _through: data.through,
      _expected_revision: data.expected_revision,
      _reason: data.reason,
    });
    if (error || !state) throw new Error(error?.message || "Unable to change accounting period.");
    return state as import("@/lib/fiscal-lock").FiscalLockState;
  });

export const updateBusinessSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => businessSettingsInput.parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "settings:manage");
    const client = db(context.supabase);
    const { business_id, name, phone, email, address, tax_id, logo_url, ...settingsPatch } = data;

    if (
      name !== undefined ||
      phone !== undefined ||
      email !== undefined ||
      address !== undefined ||
      tax_id !== undefined ||
      logo_url !== undefined
    ) {
      const { error: bizErr } = await client
        .from("businesses")
        .update({
          ...(name !== undefined ? { name } : {}),
          ...(phone !== undefined ? { phone } : {}),
          ...(email !== undefined ? { email: email || null } : {}),
          ...(address !== undefined ? { address } : {}),
          ...(tax_id !== undefined ? { tax_id } : {}),
          ...(logo_url !== undefined ? { logo_url } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq("id", business_id);
      if (bizErr) throw new Error(bizErr.message);
    }

    if (Object.keys(settingsPatch).length > 0) {
      const { error: setErr } = await client
        .from("business_settings")
        .update({ ...settingsPatch, updated_at: new Date().toISOString() })
        .eq("business_id", business_id);
      if (setErr) throw new Error(setErr.message);
    }

    return { ok: true };
  });

// ============ DASHBOARD ============
export const getBusinessDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "dashboard:view");
    const access = await resolveUserPermissions(context.supabase, data.business_id, context.userId);
    const canViewProfits = access.permissions.includes("profits:view");
    const client = db(context.supabase);

    const [
      { data: sales },
      { data: purchases },
      { data: expenses },
      { data: parties },
      { data: accounts },
      { data: products },
      { data: notifications },
    ] = await Promise.all([
      client
        .from("sales")
        .select("*, parties(name, phone)")
        .eq("business_id", data.business_id)
        .order("issued_at", { ascending: false }),
      client
        .from("purchases")
        .select("*, parties(name, phone)")
        .eq("business_id", data.business_id)
        .order("billed_at", { ascending: false }),
      client
        .from("business_expenses")
        .select("*, expense_categories(name, color)")
        .eq("business_id", data.business_id)
        .order("occurred_at", { ascending: false }),
      client
        .from("parties")
        .select("*")
        .eq("business_id", data.business_id)
        .eq("is_archived", false),
      client
        .rpc("read_business_accounts", { _business_id: data.business_id })
        .eq("is_archived", false),
      client
        .rpc("read_business_products", { _business_id: data.business_id })
        .eq("is_archived", false),
      client
        .from("business_notifications")
        .select("*")
        .eq("business_id", data.business_id)
        .eq("is_read", false)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    const salesRows = (sales ?? []) as SaleRecord[];
    const purchaseRows = (purchases ?? []) as PurchaseRecord[];
    const expenseRows = (expenses ?? []) as BusinessExpenseRecord[];
    const partyRows = (parties ?? []) as PartyRecord[];
    const accountRows = (accounts ?? []) as BusinessAccountRecord[];
    const productRows = (products ?? []) as ProductRecord[];

    const cogs = await saleCogs(client, data.business_id, salesRows, canViewProfits);
    const pnl = computeProfitAndLoss({
      sales: salesRows.map((s) => ({
        totalMinor: Number(s.total_minor),
        taxMinor: Number(s.tax_minor),
        status: s.status,
        cogsMinor: cogs.get(s.id),
      })),
      purchases: purchaseRows.map((p) => ({ totalMinor: p.total_minor, status: p.status })),
      expenses: expenseRows.map((e) => ({ amountMinor: e.amount_minor })),
    });

    const receivableMinor = partyRows
      .filter((p) => p.current_balance_minor > 0)
      .reduce((s, p) => s + p.current_balance_minor, 0);
    const payableMinor = partyRows
      .filter((p) => p.current_balance_minor < 0)
      .reduce((s, p) => s + Math.abs(p.current_balance_minor), 0);

    const cashBalanceMinor = accountRows
      .filter((a) => a.account_type === "cash")
      .reduce((s, a) => s + a.current_balance_minor, 0);
    const bankBalanceMinor = accountRows
      .filter((a) => a.account_type !== "cash")
      .reduce((s, a) => s + a.current_balance_minor, 0);

    const inventorySummary = computeInventoryValuation(
      productRows.map((p) => ({
        id: p.id,
        name: p.name,
        currentStock: Number(p.current_stock),
        purchasePriceMinor: p.purchase_price_minor ?? 0,
        sellingPriceMinor: p.selling_price_minor,
        minStockThreshold: Number(p.min_stock_threshold),
      })),
    );

    // Monthly series (last 6 months) & Yearly series (last 12 months)
    const monthBuckets = new Map<
      string,
      { month: string; sales: number; expenses: number; purchases: number }
    >();
    const yearBuckets = new Map<
      string,
      { month: string; sales: number; expenses: number; purchases: number }
    >();
    const now = new Date();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
      yearBuckets.set(key, { month: label, sales: 0, expenses: 0, purchases: 0 });
      if (i < 6) {
        monthBuckets.set(key, { month: label, sales: 0, expenses: 0, purchases: 0 });
      }
    }
    for (const s of salesRows) {
      if (s.status === "cancelled" || s.status === "returned" || s.status === "draft") continue;
      const key = s.issued_at.slice(0, 7);
      const b = monthBuckets.get(key);
      if (b) b.sales += s.total_minor / 100;
      const y = yearBuckets.get(key);
      if (y) y.sales += s.total_minor / 100;
    }
    for (const p of purchaseRows) {
      if (p.status === "cancelled" || p.status === "returned") continue;
      const key = p.billed_at.slice(0, 7);
      const b = monthBuckets.get(key);
      if (b) b.purchases += p.total_minor / 100;
      const y = yearBuckets.get(key);
      if (y) y.purchases += p.total_minor / 100;
    }
    for (const e of expenseRows) {
      const key = e.occurred_at.slice(0, 7);
      const b = monthBuckets.get(key);
      if (b) b.expenses += e.amount_minor / 100;
      const y = yearBuckets.get(key);
      if (y) y.expenses += e.amount_minor / 100;
    }

    return {
      canViewProfits,
      kpis: {
        totalSalesMinor: pnl.totalSalesMinor,
        totalIncomeMinor: pnl.totalSalesMinor,
        totalPurchasesMinor: canViewProfits ? pnl.totalPurchasesMinor : null,
        totalExpensesMinor: pnl.totalExpensesMinor,
        netProfitMinor: canViewProfits ? pnl.netProfitMinor : null,
        receivableMinor,
        payableMinor,
        cashBalanceMinor,
        bankBalanceMinor,
      },
      inventorySummary,
      lowStockProducts: productRows
        .filter(
          (p) => p.track_inventory && Number(p.current_stock) <= Number(p.min_stock_threshold),
        )
        .slice(0, 6),
      recentSales: salesRows.slice(0, 5),
      recentExpenses: expenseRows.slice(0, 5),
      monthlyChart: Array.from(monthBuckets.values()),
      yearlyChart: Array.from(yearBuckets.values()),
      unreadNotifications: notifications ?? [],
    };
  });

// ============ PARTIES & LEDGER ============
export const listParties = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "parties:read");
    const client = db(context.supabase);
    const { data: rows, error } = await client
      .from("parties")
      .select("*")
      .eq("business_id", data.business_id)
      .eq("is_archived", false)
      .order("name", { ascending: true });
    if (error) throw new Error(error.message);
    return (rows ?? []) as PartyRecord[];
  });

export const createParty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => partyInput.parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "parties:write");
    const client = db(context.supabase);
    const signedOpening =
      data.opening_balance_type === "payable"
        ? -Math.abs(data.opening_balance_minor)
        : Math.abs(data.opening_balance_minor);

    const { data: row, error } = await client
      .from("parties")
      .insert({
        ...data,
        email: data.email || null,
        current_balance_minor: signedOpening,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);

    return row as PartyRecord;
  });

export const updateParty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        party_id: z.string().uuid(),
        type: z.enum(["customer", "supplier", "both"]).optional(),
        name: z.string().trim().min(1).max(100).optional(),
        phone: z.string().max(30).nullable().optional(),
        email: z.string().email().nullable().optional().or(z.literal("")),
        address: z.string().max(200).nullable().optional(),
        tax_number: z.string().max(50).nullable().optional(),
        notes: z.string().max(500).nullable().optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "parties:write");
    const client = db(context.supabase);
    const { business_id, party_id, ...patch } = data;
    const { data: row, error } = await client
      .from("parties")
      .update({
        ...patch,
        ...(patch.email !== undefined ? { email: patch.email || null } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", party_id)
      .eq("business_id", business_id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row as PartyRecord;
  });

export const getPartyLedger = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z.object({ business_id: z.string().uuid(), party_id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "parties:read");
    const client = db(context.supabase);
    const { data: party, error: partyError } = await client
      .from("parties")
      .select("*")
      .eq("id", data.party_id)
      .eq("business_id", data.business_id)
      .single();
    if (partyError || !party) throw new Error("Party not found.");
    const entries: any[] = [];
    for (let offset = 0; offset < 20000; offset += 500) {
      const {
        data: page,
        error,
        count,
      } = await client
        .from("ledger_entries")
        .select("*", { count: "exact" })
        .eq("party_id", data.party_id)
        .eq("business_id", data.business_id)
        .order("occurred_at", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + 499);
      if (error || !page || count == null) throw new Error("Unable to read complete statement.");
      entries.push(...page);
      if (entries.length >= count) return { party: party as PartyRecord, entries };
      if (page.length !== 500) throw new Error("Incomplete ledger; retry the statement.");
    }
    throw new Error("Ledger exceeds 20,000 entries. Contact support for a complete export.");
  });

export const recordPartyPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => partyPaymentInput.parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "parties:write");
    const client = db(context.supabase);
    const { data: payId, error } = await client.rpc("record_party_payment", {
      _business_id: data.business_id,
      _party_id: data.party_id,
      _direction: data.direction,
      _amount_minor: data.amount_minor,
      _account_id: data.account_id ?? null,
      _sale_id: data.sale_id ?? null,
      _purchase_id: data.purchase_id ?? null,
      _payment_method: data.payment_method,
      _reference_number: data.reference_number ?? null,
      _note: data.note ?? null,
      _paid_at: data.paid_at ?? new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { id: payId as string };
  });

// ============ INVENTORY ============
export const listProducts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "inventory:read");
    const client = db(context.supabase);
    const [{ data: products, error }, { data: categories }, { data: movements }] =
      await Promise.all([
        client
          .rpc("read_business_products", { _business_id: data.business_id })
          .eq("is_archived", false)
          .order("name", { ascending: true }),
        client
          .from("product_categories")
          .select("*")
          .eq("business_id", data.business_id)
          .order("name", { ascending: true }),
        client
          .rpc("read_business_stock_movements", { _business_id: data.business_id })
          .order("created_at", { ascending: false })
          .limit(60),
      ]);
    if (error) throw new Error(error.message);
    const access = await resolveUserPermissions(context.supabase, data.business_id, context.userId);
    const productRows = (products ?? []) as ProductRecord[];
    const cats = (categories ?? []) as { id: string; name: string }[];
    const byProduct = new Map(productRows.map((p) => [p.id, { name: p.name, unit: p.unit }]));
    return {
      canViewCosts: access.permissions.includes("profits:view"),
      products: productRows.map((p) => ({
        ...p,
        product_categories: cats.find((c) => c.id === p.category_id) ?? null,
      })),
      categories: categories ?? [],
      movements: (movements ?? []).map((m: any) => ({
        ...m,
        products: byProduct.get(m.product_id) ?? null,
      })),
    };
  });

export const createProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => productInput.parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "inventory:write");
    const client = db(context.supabase);
    const { data: prod, error } = await client
      .from("products")
      .insert({
        ...data,
        sku: data.sku || null,
        barcode: data.barcode || null,
        category_id: data.category_id || null,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    return prod as ProductRecord;
  });

export const importInventoryCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z.object({ business_id: z.string().uuid(), csv: z.string().max(256000) }).parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "inventory:write");
    const rows = parseInventoryCsv(data.csv);
    // One atomic multi-row INSERT: uniqueness or opening-stock trigger errors roll back the batch.
    const { error } = await db(context.supabase)
      .from("products")
      .insert(
        rows.map((row) => ({
          ...row,
          business_id: data.business_id,
        })),
      );
    if (error)
      throw new Error(
        "Import could not be confirmed. Refresh the product catalog and check SKU/barcode conflicts before retrying.",
      );
    return { count: rows.length };
  });

export const createProductCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z.object({ business_id: z.string().uuid(), name: z.string().trim().min(1).max(60) }).parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "inventory:write");
    const client = db(context.supabase);
    const { data: row, error } = await client
      .from("product_categories")
      .insert(data)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const updateProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        product_id: z.string().uuid(),
        category_id: z.string().uuid().nullable().optional(),
        name: z.string().trim().min(1).max(120).optional(),
        sku: z.string().max(50).nullable().optional(),
        barcode: z.string().max(60).nullable().optional(),
        unit: z.string().trim().min(1).max(20).optional(),
        purchase_price_minor: z.number().int().min(0).optional(),
        selling_price_minor: z.number().int().min(0).optional(),
        wholesale_price_minor: z.number().int().min(0).nullable().optional(),
        mrp_minor: z.number().int().min(0).nullable().optional(),
        tax_rate_bps: z.number().int().min(0).max(10000).optional(),
        min_stock_threshold: z.number().min(0).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "inventory:write");
    const client = db(context.supabase);
    const { business_id, product_id, ...patch } = data;
    if (patch.purchase_price_minor !== undefined)
      await assertPermission(context.supabase, business_id, context.userId, "profits:view");
    const { data: row, error } = await client
      .from("products")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", product_id)
      .eq("business_id", business_id)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return row as ProductRecord;
  });

export const adjustProductStock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => stockAdjustmentInput.parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "inventory:write");
    const client = db(context.supabase);
    const { data: nextStock, error } = await client.rpc("adjust_business_stock_atomic", {
      _business_id: data.business_id,
      _product_id: data.product_id,
      _direction: data.direction,
      _quantity: data.quantity,
      _unit_cost_minor: data.unit_cost_minor ?? null,
      _note: data.note ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true, current_stock: nextStock };
  });

// ============ SALES & PURCHASES ============
// Checkout-specific projection: do not send cost prices, account balances, bank details,
// customer phone numbers or transaction history to the register.
export const getPosCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    for (const permission of [
      "sales:read",
      "sales:write",
      "inventory:read",
      "parties:read",
    ] as const) {
      await assertPermission(context.supabase, data.business_id, context.userId, permission);
    }
    const client = db(context.supabase);
    const [products, customers, accounts] = await Promise.all([
      client
        .from("products")
        .select(
          "id,name,sku,barcode,unit,selling_price_minor,wholesale_price_minor,tax_rate_bps,current_stock,track_inventory",
        )
        .eq("business_id", data.business_id)
        .eq("is_archived", false)
        .order("name")
        .limit(1000),
      client
        .from("parties")
        .select("id,name")
        .eq("business_id", data.business_id)
        .eq("is_archived", false)
        .in("type", ["customer", "both"])
        .order("name")
        .limit(1000),
      client
        .from("business_accounts")
        .select("id,name,account_type")
        .eq("business_id", data.business_id)
        .eq("is_archived", false)
        .order("name")
        .limit(1000),
    ]);
    if (products.error || customers.error || accounts.error)
      throw new Error("Could not load register catalog.");
    return {
      products: (products.data ?? []) as import("@/lib/pos-checkout").PosProduct[],
      customers: (customers.data ?? []) as import("@/lib/pos-checkout").PosCustomer[],
      accounts: (accounts.data ?? []) as import("@/lib/pos-checkout").PosAccount[],
    };
  });

export const listSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "sales:read");
    const client = db(context.supabase);
    const { data: rows, error } = await client
      .from("sales")
      .select(
        "*, parties(name, phone), sales_items(id,product_id,item_name,quantity,unit_price_minor,discount_minor,tax_rate_bps,tax_minor,line_total_minor)",
      )
      .eq("business_id", data.business_id)
      .order("issued_at", { ascending: false });
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/** Read one persisted sale for a receipt. Do not expose purchase costs or unrelated records. */
export const getSaleForPrint = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z.object({ business_id: z.string().uuid(), sale_id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "sales:read");
    const { data: sale, error } = await db(context.supabase)
      .from("sales")
      .select(
        "id,business_id,invoice_number,sale_type,status,issued_at,subtotal_minor,discount_minor,tax_minor,total_minor,paid_minor,due_minor,due_date,notes,parties(name),sales_items(id,item_name,quantity,unit_price_minor,discount_minor,tax_minor,line_total_minor)",
      )
      .eq("business_id", data.business_id)
      .eq("id", data.sale_id)
      .maybeSingle();
    if (error || !sale) throw new Error("Invoice is not available in this business.");
    return sale as import("@/lib/sale-document").SalePrintRecord;
  });

export const createSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => createSaleInput.parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "sales:write");
    const client = db(context.supabase);
    const { data: saleId, error } = await client.rpc("record_business_sale", {
      _business_id: data.business_id,
      _party_id: data.party_id ?? null,
      _items: data.items,
      _discount_minor: data.discount_minor,
      _paid_minor: data.paid_minor,
      _payment_method: data.payment_method,
      _account_id: data.account_id ?? null,
      _issued_at: data.issued_at ?? new Date().toISOString(),
      _due_date: data.due_date ?? null,
      _notes: data.notes ?? null,
      _sale_type: data.sale_type,
    });
    if (error) throw new Error(error.message);
    return { id: saleId as string };
  });

export const syncBusinessWrite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => businessWriteInput.parse(v))
  .handler(async ({ data, context }) => {
    if (data.user_id !== context.userId) throw new Error("The signed-in account changed.");
    const { data: id, error } = await db(context.supabase).rpc("sync_business_write", {
      _business_id: data.payload.business_id,
      _request_id: data.request_id,
      _kind: data.kind,
      _payload: data.payload,
    });
    if (error || typeof id !== "string")
      throw new Error(error?.message ?? "Posting not confirmed.");
    return { id };
  });

export const syncPosSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => posSyncInput.parse(v))
  .handler(async ({ data, context }) => {
    if (data.user_id !== context.userId)
      throw new Error("The signed-in account changed. Do not sync another user’s sale.");
    const { data: id, error } = await db(context.supabase).rpc("sync_pos_sale", {
      _business_id: data.business_id,
      _request_id: data.request_id,
      _payload: data.payload,
    });
    if (error) throw new Error(error.message);
    if (typeof id !== "string") throw new Error("Unconfirmed POS posting.");
    return { id };
  });

export const setPartyReminderConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        party_id: z.string().uuid(),
        channel: z.enum(["sms", "whatsapp"]),
        enabled: z.boolean(),
      })
      .strict()
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const { error } = await db(context.supabase).rpc("set_party_reminder_consent", {
      _business_id: data.business_id,
      _party_id: data.party_id,
      _channel: data.channel,
      _enabled: data.enabled,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const createPartyFollowup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z.object({ business_id: z.string().uuid(), party_id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const { data: id, error } = await db(context.supabase).rpc("create_party_followup", {
      _business_id: data.business_id,
      _party_id: data.party_id,
    });
    if (error || typeof id !== "string")
      throw new Error(error?.message ?? "Follow-up could not be recorded.");
    return { id };
  });

export const convertQuotation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        quotation_id: z.string().uuid(),
        paid_minor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        payment_method: z.enum(["credit", "cash", "bank_transfer", "qr_wallet"]),
        account_id: z.string().uuid().nullable(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "sales:write");
    const { data: id, error } = await db(context.supabase).rpc("convert_business_quotation", {
      _business_id: data.business_id,
      _quotation_id: data.quotation_id,
      _paid_minor: data.paid_minor,
      _payment_method: data.payment_method,
      _account_id: data.account_id,
    });
    if (error) throw new Error(error.message);
    return { id: id as string };
  });

export const returnSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        sale_id: z.string().uuid(),
        note: z.string().optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "sales:return");
    const client = db(context.supabase);
    const { error } = await client.rpc("reverse_business_document", {
      _business_id: data.business_id,
      _document_id: data.sale_id,
      _kind: "sale",
      _cancel: false,
      _note: data.note ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const cancelSale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        sale_id: z.string().uuid(),
        reason: z.string().optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "sales:return");
    const client = db(context.supabase);
    const { error } = await client.rpc("reverse_business_document", {
      _business_id: data.business_id,
      _document_id: data.sale_id,
      _kind: "sale",
      _cancel: true,
      _note: data.reason ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listPurchases = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "purchases:read");
    const client = db(context.supabase);
    const { data: rows, error } = await client
      .from("purchases")
      .select("*, parties(name, phone), purchase_items(*)")
      .eq("business_id", data.business_id)
      .order("billed_at", { ascending: false });
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const createPurchase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => createPurchaseInput.parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "purchases:write");
    const client = db(context.supabase);
    const { data: purId, error } = await client.rpc("record_business_purchase", {
      _business_id: data.business_id,
      _party_id: data.party_id ?? null,
      _items: data.items,
      _discount_minor: data.discount_minor,
      _paid_minor: data.paid_minor,
      _payment_method: data.payment_method,
      _account_id: data.account_id ?? null,
      _billed_at: data.billed_at ?? new Date().toISOString(),
      _due_date: data.due_date ?? null,
      _notes: data.notes ?? null,
    });
    if (error) throw new Error(error.message);
    return { id: purId as string };
  });

export const returnPurchase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z.object({ business_id: z.string().uuid(), purchase_id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "purchases:write");
    const client = db(context.supabase);
    const { error } = await client.rpc("reverse_business_document", {
      _business_id: data.business_id,
      _document_id: data.purchase_id,
      _kind: "purchase",
      _cancel: false,
      _note: null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ EXPENSES ============
export const listBusinessExpenses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "expenses:read");
    const client = db(context.supabase);
    const [{ data: expenses, error }, { data: categories }] = await Promise.all([
      client
        .from("business_expenses")
        .select("*, expense_categories(name, color)")
        .eq("business_id", data.business_id)
        .order("occurred_at", { ascending: false }),
      client
        .from("expense_categories")
        .select("*")
        .eq("business_id", data.business_id)
        .order("name", { ascending: true }),
    ]);
    if (error) throw new Error(error.message);
    return { expenses: (expenses ?? []) as BusinessExpenseRecord[], categories: categories ?? [] };
  });

export const createExpenseCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        name: z.string().trim().min(1).max(60),
        color: z.string().max(20).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "expenses:write");
    const client = db(context.supabase);
    const { data: row, error } = await client
      .from("expense_categories")
      .insert({ business_id: data.business_id, name: data.name, color: data.color || "#3ab98d" })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const createBusinessExpense = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => businessExpenseInput.parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "expenses:write");
    const client = db(context.supabase);
    const { data: row, error } = await client.rpc("record_business_expense_atomic", {
      _business_id: data.business_id,
      _title: data.title,
      _amount_minor: data.amount_minor,
      _account_id: data.account_id ?? null,
      _category_id: data.category_id ?? null,
      _payment_method: data.payment_method,
      _vendor_name: data.vendor_name ?? null,
      _reference_number: data.reference_number ?? null,
      _occurred_at: data.occurred_at ?? new Date().toISOString(),
      _notes: data.notes ?? null,
    });
    if (error) throw new Error(error.message);
    const expense = Array.isArray(row) ? row[0] : row;
    if (!expense) throw new Error("Expense response missing.");
    return expense as BusinessExpenseRecord;
  });

// ============ ACCOUNTS & TRANSFERS ============
export const listBusinessAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const client = db(context.supabase);
    const [{ data: accounts, error }, { data: transactions }] = await Promise.all([
      client
        .rpc("read_business_accounts", { _business_id: data.business_id })
        .eq("is_archived", false)
        .order("created_at", { ascending: true }),
      client
        .from("account_transactions")
        .select("*, business_accounts!account_transactions_account_id_fkey(name)")
        .eq("business_id", data.business_id)
        .order("occurred_at", { ascending: false })
        .limit(80),
    ]);
    if (error) throw new Error(error.message);
    return {
      accounts: (accounts ?? []) as BusinessAccountRecord[],
      transactions: transactions ?? [],
    };
  });

export const createBusinessAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => businessAccountInput.parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "accounts:write");
    const client = db(context.supabase);
    const { data: acc, error } = await client
      .from("business_accounts")
      .insert({ ...data, current_balance_minor: data.opening_balance_minor })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return acc as BusinessAccountRecord;
  });

export const transferBusinessFunds = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => accountTransferInput.parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "accounts:write");
    const client = db(context.supabase);
    const { error } = await client.rpc("record_account_transfer", {
      _business_id: data.business_id,
      _from_account_id: data.from_account_id,
      _to_account_id: data.to_account_id,
      _amount_minor: data.amount_minor,
      _note: data.note ?? null,
      _occurred_at: data.occurred_at ?? new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const toggleReconcileAccountTx = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({ business_id: z.string().uuid(), tx_id: z.string().uuid(), reconciled: z.boolean() })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "accounts:write");
    const client = db(context.supabase);
    const { error } = await client
      .from("account_transactions")
      .update({ reconciled: data.reconciled })
      .eq("id", data.tx_id)
      .eq("business_id", data.business_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const recordAccountManualTx = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        account_id: z.string().uuid(),
        tx_type: z.enum(["inflow", "outflow"]),
        amount_minor: z.number().int().positive(),
        note: z.string().max(250).optional().nullable(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "accounts:write");
    const client = db(context.supabase);
    const { error } = await client.rpc("record_business_manual_tx", {
      _business_id: data.business_id,
      _account_id: data.account_id,
      _tx_type: data.tx_type,
      _amount_minor: data.amount_minor,
      _note: data.note ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============ STAFF, ROLES & ACTIVITY LOGS ============
export const listBusinessStaff = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "staff:manage");
    const client = db(context.supabase);
    const [{ data: members }, { data: roles }, { data: logs }] = await Promise.all([
      client
        .from("business_members")
        .select("*, roles(id, key, name, description)")
        .eq("business_id", data.business_id)
        .order("created_at", { ascending: true }),
      client
        .from("roles")
        .select("*, role_permissions(permission_code)")
        .or(`business_id.is.null,business_id.eq.${data.business_id}`),
      client
        .from("activity_logs")
        .select("*")
        .eq("business_id", data.business_id)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    return { members: members ?? [], roles: roles ?? [], logs: logs ?? [] };
  });

export const inviteBusinessMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => inviteStaffInput.parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "staff:manage");
    const { data: id, error } = await db(context.supabase).rpc("manage_business_staff", {
      _business_id: data.business_id,
      _action: "invite",
      _role_id: data.role_id,
      _email: data.email,
      _display_name: data.display_name ?? null,
    });
    if (error) throw new Error(error.message);
    return { id };
  });

export const updateBusinessMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        member_id: z.string().uuid(),
        role_id: z.string().uuid().optional(),
        status: z.enum(["active", "invited", "disabled"]).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "staff:manage");
    const { error } = await db(context.supabase).rpc("manage_business_staff", {
      _business_id: data.business_id,
      _action: "update",
      _member_id: data.member_id,
      _role_id: data.role_id ?? null,
      _status: data.status ?? null,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const removeBusinessMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z.object({ business_id: z.string().uuid(), member_id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "staff:manage");
    const { error } = await db(context.supabase).rpc("manage_business_staff", {
      _business_id: data.business_id,
      _action: "remove",
      _member_id: data.member_id,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const createCustomRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        name: z.string().trim().min(2).max(50),
        description: z.string().max(160).optional(),
        permissions: z.array(z.enum(BUSINESS_PERMISSIONS)).min(1).max(BUSINESS_PERMISSIONS.length),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "staff:manage");
    const client = db(context.supabase);
    const key =
      data.name.toLowerCase().replace(/[^a-z0-9]+/g, "_") + "_" + Date.now().toString().slice(-4);
    const { data: role, error } = await client
      .from("roles")
      .insert({
        business_id: data.business_id,
        key,
        name: data.name,
        description: data.description || "Custom business role",
        is_system: false,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    const validCodes = data.permissions.filter((p) =>
      (BUSINESS_PERMISSIONS as readonly string[]).includes(p),
    );
    if (validCodes.length > 0) {
      const { error: permissionError } = await client
        .from("role_permissions")
        .insert(
          [...new Set(validCodes)].map((code) => ({ role_id: role.id, permission_code: code })),
        );
      if (permissionError) throw new Error(permissionError.message);
    }
    return role;
  });

// ============ DOCUMENTS & NOTIFICATIONS ============
export const listBusinessDocuments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const client = db(context.supabase);
    const { data: rows, error } = await client
      .from("business_attachments")
      .select("*")
      .eq("business_id", data.business_id)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const createBusinessDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        entity_type: z
          .enum(["sale", "purchase", "expense", "payment", "general"])
          .default("general"),
        entity_id: z.string().uuid().optional().nullable(),
        file_name: z.string().min(1).max(180),
        storage_path: z.string().min(1).max(400),
        mime_type: z.string().min(1).max(120),
        size_bytes: z.number().int().positive(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "documents:manage");
    const client = db(context.supabase);
    const { data: row, error } = await client
      .from("business_attachments")
      .insert({ ...data, uploaded_by: context.userId })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const deleteBusinessDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z.object({ business_id: z.string().uuid(), document_id: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "documents:manage");
    const client = db(context.supabase);
    const { data: doc } = await client
      .from("business_attachments")
      .select("storage_path")
      .eq("id", data.document_id)
      .eq("business_id", data.business_id)
      .single();
    if (doc?.storage_path) {
      await context.supabase.storage.from("receipts").remove([doc.storage_path]);
    }
    const { error } = await client
      .from("business_attachments")
      .delete()
      .eq("id", data.document_id)
      .eq("business_id", data.business_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const markBusinessNotificationRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({ business_id: z.string().uuid(), notification_id: z.string().uuid().optional() })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const client = db(context.supabase);
    let q = client
      .from("business_notifications")
      .update({ is_read: true })
      .eq("business_id", data.business_id);
    if (data.notification_id) {
      q = q.eq("id", data.notification_id);
    }
    const { error } = await q;
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listBusinessNotifications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const client = db(context.supabase);
    const { data: rows, error } = await client
      .from("business_notifications")
      .select("*")
      .eq("business_id", data.business_id)
      .order("created_at", { ascending: false })
      .limit(40);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const dispatchPaymentReminder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        party_id: z.string().uuid(),
        channel: z.enum(["in_app", "email", "sms", "whatsapp"]),
        message: z.string().min(1).max(500),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    if (data.channel !== "in_app") throw new Error("External reminder delivery is not configured.");
    const { data: id, error } = await db(context.supabase).rpc("create_party_followup", {
      _business_id: data.business_id,
      _party_id: data.party_id,
    });
    if (error || typeof id !== "string")
      throw new Error(error?.message ?? "Follow-up could not be recorded.");
    return { notificationId: id, deliveryStatus: "delivered" };
  });

// ============ REPORTS & ANALYTICS ============
export const getBusinessReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        from: z.string().datetime().optional(),
        to: z.string().datetime().optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "reports:view");
    if (data.from && data.to && Date.parse(data.from) > Date.parse(data.to))
      throw new Error("Invalid report date range.");
    const access = await resolveUserPermissions(context.supabase, data.business_id, context.userId);
    const canViewProfits = access.permissions.includes("profits:view");
    const client = db(context.supabase);

    let salesQ = client
      .from("sales")
      .select("*, parties(name)", { count: "exact" })
      .eq("business_id", data.business_id)
      .eq("sale_type", "invoice")
      .order("issued_at", { ascending: false });
    let purQ = client
      .from("purchases")
      .select("*, parties(name)", { count: "exact" })
      .eq("business_id", data.business_id)
      .order("billed_at", { ascending: false });
    let expQ = client
      .from("business_expenses")
      .select("*, expense_categories(name)", { count: "exact" })
      .eq("business_id", data.business_id)
      .order("occurred_at", { ascending: false });

    if (data.from) {
      salesQ = salesQ.gte("issued_at", data.from);
      purQ = purQ.gte("billed_at", data.from);
      expQ = expQ.gte("occurred_at", data.from);
    }
    if (data.to) {
      salesQ = salesQ.lte("issued_at", data.to);
      purQ = purQ.lte("billed_at", data.to);
      expQ = expQ.lte("occurred_at", data.to);
    }

    let movementQ = client
      .rpc("read_business_stock_movements", { _business_id: data.business_id }, { count: "exact" })
      .order("created_at", { ascending: false });
    let cashQ = client
      .from("account_transactions")
      .select("*, business_accounts!account_transactions_account_id_fkey(name)", { count: "exact" })
      .eq("business_id", data.business_id)
      .order("occurred_at", { ascending: false });
    if (data.from) {
      movementQ = movementQ.gte("created_at", data.from);
      cashQ = cashQ.gte("occurred_at", data.from);
    }
    if (data.to) {
      movementQ = movementQ.lte("created_at", data.to);
      cashQ = cashQ.lte("occurred_at", data.to);
    }
    // Do not silently truncate at the Data API row limit or turn a failed query into zero revenue.
    async function reportRows(query: any) {
      const rows: any[] = [];
      const pageSize = 500;
      query.order("id", { ascending: true });
      for (let offset = 0; offset < 20000; offset += pageSize) {
        const { data: page, error, count } = await query.range(offset, offset + pageSize - 1);
        if (error || !page || count == null)
          throw new Error("Unable to load complete business report.");
        rows.push(...page);
        if (rows.length >= count) return rows;
        if (page.length !== pageSize) throw new Error("Incomplete report. Retry the report.");
      }
      throw new Error("Report exceeds 20,000 rows. Narrow the date range.");
    }
    const [
      sales,
      purchases,
      expenses,
      products,
      parties,
      movements,
      accTx,
      vatIdentities,
      vatRates,
    ] = await Promise.all([
      reportRows(salesQ),
      reportRows(purQ),
      reportRows(expQ),
      reportRows(
        client
          .rpc("read_business_products", { _business_id: data.business_id }, { count: "exact" })
          .eq("is_archived", false),
      ),
      reportRows(
        client
          .from("parties")
          .select("*", { count: "exact" })
          .eq("business_id", data.business_id)
          .eq("is_archived", false),
      ),
      reportRows(movementQ),
      reportRows(cashQ),
      reportRows(
        client.rpc(
          "read_vat_rate_review",
          { _business_id: data.business_id, _from: data.from ?? null, _to: data.to ?? null },
          { count: "exact" },
        ),
      ),
      reportRows(
        client.rpc(
          "read_vat_identity_snapshots",
          {
            _business_id: data.business_id,
            _from: data.from ?? null,
            _to: data.to ?? null,
          },
          { count: "exact" },
        ),
      ),
    ]);

    const salesRows = (sales ?? []) as SaleRecord[];
    const purRows = (purchases ?? []) as PurchaseRecord[];
    const expRows = (expenses ?? []) as BusinessExpenseRecord[];
    const prodRows = (products ?? []) as ProductRecord[];
    const partyRows = (parties ?? []) as PartyRecord[];

    const cogs = await saleCogs(client, data.business_id, salesRows, canViewProfits);
    const pnl = computeProfitAndLoss({
      sales: salesRows.map((s) => ({
        totalMinor: Number(s.total_minor),
        taxMinor: Number(s.tax_minor),
        status: s.status,
        cogsMinor: cogs.get(s.id),
      })),
      purchases: purRows.map((p) => ({ totalMinor: p.total_minor, status: p.status })),
      expenses: expRows.map((e) => ({ amountMinor: e.amount_minor })),
    });
    const valuation = computeInventoryValuation(
      prodRows.map((p) => ({
        id: p.id,
        name: p.name,
        currentStock: Number(p.current_stock),
        purchasePriceMinor: p.purchase_price_minor ?? 0,
        sellingPriceMinor: p.selling_price_minor,
        minStockThreshold: Number(p.min_stock_threshold),
      })),
    );

    return {
      canViewProfits,
      pnl: canViewProfits
        ? pnl
        : {
            ...pnl,
            totalPurchasesMinor: null,
            totalCogsMinor: null,
            grossProfitMinor: null,
            netProfitMinor: null,
          },
      valuation,
      sales: salesRows,
      purchases: purRows,
      expenses: expRows,
      products: prodRows,
      customers: partyRows.filter((p) => p.type === "customer" || p.type === "both"),
      suppliers: partyRows.filter((p) => p.type === "supplier" || p.type === "both"),
      movements: (movements ?? []).map((m: any) => ({
        ...m,
        products: prodRows.find((p) => p.id === m.product_id) ?? null,
      })),
      cashFlow: accTx ?? [],
      vatRates: vatRates as import("@/lib/vat-rate-review").RateRow[],
      vatIdentities: vatIdentities as {
        id: string;
        document_kind: "sale" | "purchase";
        party_name: string | null;
        tax_id: string | null;
      }[],
    };
  });

// ============ DEMO SEEDER FOR INSTANT EVALUATION ============
export const seedBusinessSampleData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "settings:manage");
    const client = db(context.supabase);

    const { data: accounts } = await client
      .from("business_accounts")
      .select("id,name,account_type")
      .eq("business_id", data.business_id);
    const cashAcc =
      (accounts ?? []).find((a: BusinessAccountRecord) => a.account_type === "cash") ??
      accounts?.[0];

    const { data: cust, error: custError } = await client
      .from("parties")
      .insert({
        business_id: data.business_id,
        type: "customer",
        name: "Sagarmatha Mini Mart",
        phone: "9841234567",
        address: "Patan, Lalitpur",
        opening_balance_minor: 0,
        current_balance_minor: 0,
      })
      .select()
      .single();

    if (custError) throw new Error(custError.message);

    const { data: sup, error: supError } = await client
      .from("parties")
      .insert({
        business_id: data.business_id,
        type: "supplier",
        name: "Everest Wholesale Distributors",
        phone: "9851098765",
        address: "Kalimati, Kathmandu",
        opening_balance_minor: 0,
        current_balance_minor: 0,
      })
      .select()
      .single();

    if (supError) throw new Error(supError.message);

    const { data: prod1, error: prod1Error } = await client
      .from("products")
      .insert({
        business_id: data.business_id,
        name: "Basmati Rice 25kg",
        sku: "RICE-25",
        unit: "bag",
        purchase_price_minor: 240000,
        selling_price_minor: 285000,
        current_stock: 20,
        min_stock_threshold: 5,
      })
      .select("id,name")
      .single();

    if (prod1Error) throw new Error(prod1Error.message);

    const { data: prod2, error: prod2Error } = await client
      .from("products")
      .insert({
        business_id: data.business_id,
        name: "Mustard Oil 1L",
        sku: "OIL-1L",
        unit: "btl",
        purchase_price_minor: 28000,
        selling_price_minor: 34000,
        current_stock: 4,
        min_stock_threshold: 6,
      })
      .select("id,name")
      .single();

    if (prod2Error) throw new Error(prod2Error.message);

    if (sup && prod1) {
      const { error: purchaseError } = await client.rpc("record_business_purchase", {
        _business_id: data.business_id,
        _party_id: sup.id,
        _items: [
          {
            product_id: prod1.id,
            item_name: prod1.name,
            quantity: 10,
            unit_cost_minor: 240000,
            discount_minor: 0,
            tax_rate_bps: 0,
          },
        ],
        _discount_minor: 0,
        _paid_minor: 1400000,
        _payment_method: "bank",
        _account_id: cashAcc?.id ?? null,
      });
      if (purchaseError) throw new Error(purchaseError.message);
    }

    if (cust && prod1 && prod2) {
      const { error: saleError } = await client.rpc("record_business_sale", {
        _business_id: data.business_id,
        _party_id: cust.id,
        _items: [
          {
            product_id: prod1.id,
            item_name: prod1.name,
            quantity: 3,
            unit_price_minor: 285000,
            discount_minor: 0,
            tax_rate_bps: 1300,
          },
          {
            product_id: prod2.id,
            item_name: prod2.name,
            quantity: 2,
            unit_price_minor: 34000,
            discount_minor: 0,
            tax_rate_bps: 1300,
          },
        ],
        _discount_minor: 0,
        _paid_minor: 500000,
        _payment_method: "cash",
        _account_id: cashAcc?.id ?? null,
      });
      if (saleError) throw new Error(saleError.message);
    }

    const { error: expenseError } = await client.rpc("record_business_expense_atomic", {
      _business_id: data.business_id,
      _account_id: cashAcc?.id ?? null,
      _title: "Shop Electricity & Internet",
      _amount_minor: 450000,
      _payment_method: "cash",
      _vendor_name: "NEA / ISP",
    });
    if (expenseError) throw new Error(expenseError.message);

    return { ok: true };
  });
