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

// Helper until `supabase gen types` is refreshed against v7 migration tables
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = (supabase: unknown): any => supabase;

async function assertPermission(
  supabase: unknown,
  businessId: string,
  userId: string,
  perm: BusinessPermission,
): Promise<void> {
  const client = db(supabase);
  const { data: biz } = await client
    .from("businesses")
    .select("owner_id")
    .eq("id", businessId)
    .maybeSingle();
  if (!biz) throw new Error("Business not found.");
  if (biz.owner_id === userId) return;

  const { data: member } = await client
    .from("business_members")
    .select("status, role_id")
    .eq("business_id", businessId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!member || member.status !== "active") {
    throw new Error("Forbidden: not an active member of this business.");
  }
  const { data: rp } = await client
    .from("role_permissions")
    .select("permission_code")
    .eq("role_id", member.role_id)
    .eq("permission_code", perm)
    .maybeSingle();
  if (!rp) {
    throw new Error(`Forbidden: missing ${perm} permission.`);
  }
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
  if (!member || member.status !== "active" || !member.roles) {
    return { roleKey: "none", roleName: "No Access", permissions: [] };
  }

  const { data: perms } = await client
    .from("role_permissions")
    .select("permission_code")
    .eq("role_id", member.roles.id);

  return {
    roleKey: member.roles.key,
    roleName: member.roles.name,
    permissions: (perms ?? []).map((p: { permission_code: string }) => p.permission_code),
  };
}

// ============ BUSINESSES & SETTINGS ============
export const listMyBusinesses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const client = db(context.supabase);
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

    await client.from("activity_logs").insert({
      business_id,
      actor_user_id: context.userId,
      action: "settings.updated",
      entity_type: "business_settings",
      entity_id: business_id,
    });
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
        .select(
          canViewProfits
            ? "*, parties(name, phone), sales_items(quantity,cost_price_minor)"
            : "*, parties(name, phone)",
        )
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
        .from("business_accounts")
        .select("*")
        .eq("business_id", data.business_id)
        .eq("is_archived", false),
      client
        .from("products")
        .select("*")
        .eq("business_id", data.business_id)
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

    const pnl = computeProfitAndLoss({
      sales: salesRows.map((s) => {
        const items = (
          s as SaleRecord & { sales_items?: { quantity: number; cost_price_minor: number }[] }
        ).sales_items;
        return {
          totalMinor: Number(s.total_minor),
          taxMinor: Number(s.tax_minor),
          status: s.status,
          cogsMinor: items?.length
            ? items.reduce(
                (sum, item) =>
                  sum + Math.round(Number(item.quantity) * Number(item.cost_price_minor)),
                0,
              )
            : undefined,
        };
      }),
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
        purchasePriceMinor: p.purchase_price_minor,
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

    if (signedOpening !== 0) {
      await client.from("ledger_entries").insert({
        business_id: data.business_id,
        party_id: row.id,
        entry_type: "opening",
        debit_minor: signedOpening > 0 ? signedOpening : 0,
        credit_minor: signedOpening < 0 ? Math.abs(signedOpening) : 0,
        running_balance_minor: signedOpening,
        note: "Opening balance",
        created_by: context.userId,
      });
    }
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
    const [{ data: party }, { data: entries }] = await Promise.all([
      client
        .from("parties")
        .select("*")
        .eq("id", data.party_id)
        .eq("business_id", data.business_id)
        .single(),
      client
        .from("ledger_entries")
        .select("*")
        .eq("party_id", data.party_id)
        .eq("business_id", data.business_id)
        .order("occurred_at", { ascending: true }),
    ]);
    if (!party) throw new Error("Party not found.");
    return { party: party as PartyRecord, entries: entries ?? [] };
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
          .from("products")
          .select("*, product_categories(name)")
          .eq("business_id", data.business_id)
          .eq("is_archived", false)
          .order("name", { ascending: true }),
        client
          .from("product_categories")
          .select("*")
          .eq("business_id", data.business_id)
          .order("name", { ascending: true }),
        client
          .from("stock_movements")
          .select("*, products(name, unit)")
          .eq("business_id", data.business_id)
          .order("created_at", { ascending: false })
          .limit(60),
      ]);
    if (error) throw new Error(error.message);
    return {
      products: (products ?? []) as (ProductRecord & {
        product_categories?: { name: string } | null;
      })[],
      categories: categories ?? [],
      movements: movements ?? [],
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
      .select()
      .single();
    if (error) throw new Error(error.message);

    if (data.track_inventory && data.current_stock > 0) {
      await client.from("stock_movements").insert({
        business_id: data.business_id,
        product_id: prod.id,
        movement_type: "opening",
        quantity: data.current_stock,
        unit_cost_minor: data.purchase_price_minor,
        reference_type: "opening",
        note: "Opening stock",
        created_by: context.userId,
      });
    }
    return prod as ProductRecord;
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
    const { data: row, error } = await client
      .from("products")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", product_id)
      .eq("business_id", business_id)
      .select()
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
    const { data: prod } = await client
      .from("products")
      .select("*")
      .eq("id", data.product_id)
      .eq("business_id", data.business_id)
      .single();
    if (!prod) throw new Error("Product not found.");

    const nextStock =
      data.direction === "in"
        ? Number(prod.current_stock) + data.quantity
        : Number(prod.current_stock) - data.quantity;
    if (nextStock < 0) {
      throw new Error("Stock adjustment cannot reduce quantity below 0.");
    }

    const { error: updErr } = await client
      .from("products")
      .update({ current_stock: nextStock, updated_at: new Date().toISOString() })
      .eq("id", prod.id);
    if (updErr) throw new Error(updErr.message);

    await client.from("stock_movements").insert({
      business_id: data.business_id,
      product_id: prod.id,
      movement_type: data.direction === "in" ? "adjustment_in" : "adjustment_out",
      quantity: data.quantity,
      unit_cost_minor: data.unit_cost_minor ?? prod.purchase_price_minor,
      reference_type: "adjustment",
      note: data.note ?? "Manual stock adjustment",
      created_by: context.userId,
    });

    if (nextStock <= Number(prod.min_stock_threshold)) {
      await client.from("business_notifications").insert({
        business_id: data.business_id,
        recipient_user_id: context.userId,
        type: "low_stock",
        channel: "in_app",
        delivery_status: "delivered",
        title: `Low Stock: ${prod.name}`,
        body: `Remaining stock is ${nextStock} ${prod.unit}`,
        entity_type: "product",
        entity_id: prod.id,
      });
    }

    return { ok: true, current_stock: nextStock };
  });

// ============ SALES & PURCHASES ============
export const listSales = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "sales:read");
    const client = db(context.supabase);
    const { data: rows, error } = await client
      .from("sales")
      .select("*, parties(name, phone), sales_items(*)")
      .eq("business_id", data.business_id)
      .order("issued_at", { ascending: false });
    if (error) throw new Error(error.message);
    return rows ?? [];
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
    const { error } = await client.rpc("record_sale_return", {
      _business_id: data.business_id,
      _sale_id: data.sale_id,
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
    const { data: orig } = await client
      .from("sales")
      .select("*")
      .eq("id", data.sale_id)
      .eq("business_id", data.business_id)
      .single();
    if (!orig) throw new Error("Sale not found.");
    if (orig.status === "returned" || orig.status === "cancelled") {
      throw new Error("Sale is already returned or cancelled.");
    }
    if (orig.sale_type === "invoice") {
      const { error } = await client.rpc("record_sale_return", {
        _business_id: data.business_id,
        _sale_id: data.sale_id,
        _note: data.reason ?? `Cancelled ${orig.invoice_number}`,
      });
      if (error) throw new Error(error.message);
    }
    await client
      .from("sales")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", data.sale_id)
      .eq("business_id", data.business_id);
    await client.from("activity_logs").insert({
      business_id: data.business_id,
      actor_user_id: context.userId,
      action: "sale.cancelled",
      entity_type: "sale",
      entity_id: data.sale_id,
      metadata: { invoice_number: orig.invoice_number, reason: data.reason ?? null },
    });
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
    const { data: orig } = await client
      .from("purchases")
      .select("*, purchase_items(*)")
      .eq("id", data.purchase_id)
      .eq("business_id", data.business_id)
      .single();
    if (!orig) throw new Error("Purchase not found.");
    if (orig.status === "returned" || orig.status === "cancelled") {
      throw new Error("Purchase already returned.");
    }

    await client
      .from("purchases")
      .update({ status: "returned", updated_at: new Date().toISOString() })
      .eq("id", orig.id);

    for (const item of orig.purchase_items ?? []) {
      if (item.product_id) {
        const { data: prod } = await client
          .from("products")
          .select("current_stock")
          .eq("id", item.product_id)
          .single();
        if (prod) {
          const nextStock = Math.max(0, Number(prod.current_stock) - Number(item.quantity));
          await client
            .from("products")
            .update({ current_stock: nextStock })
            .eq("id", item.product_id);
          await client.from("stock_movements").insert({
            business_id: data.business_id,
            product_id: item.product_id,
            movement_type: "purchase_return_out",
            quantity: item.quantity,
            unit_cost_minor: item.unit_cost_minor,
            reference_type: "purchase_return",
            reference_id: orig.id,
            note: `Purchase Return ${orig.bill_number}`,
            created_by: context.userId,
          });
        }
      }
    }

    if (orig.party_id) {
      const { data: party } = await client
        .from("parties")
        .select("current_balance_minor")
        .eq("id", orig.party_id)
        .single();
      if (party) {
        const nextBal =
          Number(party.current_balance_minor) + Number(orig.total_minor) - Number(orig.paid_minor);
        await client
          .from("parties")
          .update({ current_balance_minor: nextBal })
          .eq("id", orig.party_id);
        await client.from("ledger_entries").insert({
          business_id: data.business_id,
          party_id: orig.party_id,
          entry_type: "purchase_return",
          reference_id: orig.id,
          reference_number: orig.bill_number,
          debit_minor: orig.total_minor,
          credit_minor: orig.paid_minor,
          running_balance_minor: nextBal,
          note: `Purchase Return ${orig.bill_number}`,
          created_by: context.userId,
        });
      }
    }

    if (orig.paid_minor > 0 && orig.account_id) {
      const { data: acc } = await client
        .from("business_accounts")
        .select("current_balance_minor")
        .eq("id", orig.account_id)
        .single();
      if (acc) {
        await client
          .from("business_accounts")
          .update({
            current_balance_minor: Number(acc.current_balance_minor) + Number(orig.paid_minor),
          })
          .eq("id", orig.account_id);
        await client.from("account_transactions").insert({
          business_id: data.business_id,
          account_id: orig.account_id,
          tx_type: "inflow",
          amount_minor: orig.paid_minor,
          reference_type: "purchase_return",
          reference_id: orig.id,
          note: `Supplier refund ${orig.bill_number}`,
          created_by: context.userId,
        });
      }
    }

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
    const { data: row, error } = await client
      .from("business_expenses")
      .insert({
        ...data,
        category_id: data.category_id || null,
        account_id: data.account_id || null,
        occurred_at: data.occurred_at ?? new Date().toISOString(),
        created_by: context.userId,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);

    if (data.account_id) {
      const { data: acc } = await client
        .from("business_accounts")
        .select("current_balance_minor")
        .eq("id", data.account_id)
        .single();
      if (acc) {
        await client
          .from("business_accounts")
          .update({ current_balance_minor: Number(acc.current_balance_minor) - data.amount_minor })
          .eq("id", data.account_id);
        await client.from("account_transactions").insert({
          business_id: data.business_id,
          account_id: data.account_id,
          tx_type: "outflow",
          amount_minor: data.amount_minor,
          reference_type: "expense",
          reference_id: row.id,
          note: data.title,
          occurred_at: row.occurred_at,
          created_by: context.userId,
        });
      }
    }

    await client.from("activity_logs").insert({
      business_id: data.business_id,
      actor_user_id: context.userId,
      action: "expense.created",
      entity_type: "business_expense",
      entity_id: row.id,
      metadata: { title: data.title, amount_minor: data.amount_minor },
    });

    return row as BusinessExpenseRecord;
  });

// ============ ACCOUNTS & TRANSFERS ============
export const listBusinessAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) => z.object({ business_id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const client = db(context.supabase);
    const [{ data: accounts, error }, { data: transactions }] = await Promise.all([
      client
        .from("business_accounts")
        .select("*")
        .eq("business_id", data.business_id)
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
      .select()
      .single();
    if (error) throw new Error(error.message);
    if (data.opening_balance_minor !== 0) {
      await client.from("account_transactions").insert({
        business_id: data.business_id,
        account_id: acc.id,
        tx_type: "opening",
        amount_minor: Math.abs(data.opening_balance_minor),
        note: "Opening account balance",
        created_by: context.userId,
      });
    }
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
    const client = db(context.supabase);
    const { data: member, error } = await client
      .from("business_members")
      .insert({
        business_id: data.business_id,
        invited_email: data.email.toLowerCase(),
        display_name: data.display_name,
        role_id: data.role_id,
        status: "invited",
        invited_by: context.userId,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await client.from("activity_logs").insert({
      business_id: data.business_id,
      actor_user_id: context.userId,
      action: "staff.invited",
      entity_type: "business_member",
      entity_id: member.id,
      metadata: { email: data.email },
    });
    return member;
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
    const client = db(context.supabase);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.role_id) patch.role_id = data.role_id;
    if (data.status) patch.status = data.status;
    const { error } = await client
      .from("business_members")
      .update(patch)
      .eq("id", data.member_id)
      .eq("business_id", data.business_id);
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
    const client = db(context.supabase);
    const { error } = await client
      .from("business_members")
      .delete()
      .eq("id", data.member_id)
      .eq("business_id", data.business_id);
    if (error) throw new Error(error.message);
    await client.from("activity_logs").insert({
      business_id: data.business_id,
      actor_user_id: context.userId,
      action: "staff.removed",
      entity_type: "business_member",
      entity_id: data.member_id,
    });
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
        permissions: z.array(z.string()).min(1),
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
      await client
        .from("role_permissions")
        .insert(validCodes.map((code) => ({ role_id: role.id, permission_code: code })));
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
    await assertPermission(context.supabase, data.business_id, context.userId, "parties:write");
    const client = db(context.supabase);
    // Honest provider check: external SMS/WhatsApp/Email gateways are not configured unless provider env vars exist
    const isExternalConfigured =
      (data.channel === "email" && Boolean(process.env.SMTP_HOST)) ||
      (data.channel === "sms" && Boolean(process.env.SMS_API_KEY)) ||
      (data.channel === "whatsapp" && Boolean(process.env.WHATSAPP_API_TOKEN));

    const deliveryStatus =
      data.channel === "in_app" ? "delivered" : isExternalConfigured ? "queued" : "not_configured";

    const { data: row, error } = await client
      .from("business_notifications")
      .insert({
        business_id: data.business_id,
        recipient_user_id: context.userId,
        type: "payment_reminder",
        channel: data.channel,
        delivery_status: deliveryStatus,
        title: `Payment Reminder (${data.channel.toUpperCase()})`,
        body: data.message,
        entity_type: "party",
        entity_id: data.party_id,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return { notification: row, deliveryStatus };
  });

// ============ REPORTS & ANALYTICS ============
export const getBusinessReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((v: unknown) =>
    z
      .object({
        business_id: z.string().uuid(),
        from: z.string().optional(),
        to: z.string().optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    await assertPermission(context.supabase, data.business_id, context.userId, "reports:view");
    const access = await resolveUserPermissions(context.supabase, data.business_id, context.userId);
    const canViewProfits = access.permissions.includes("profits:view");
    const client = db(context.supabase);

    let salesQ = client
      .from("sales")
      .select(
        canViewProfits
          ? "*, parties(name), sales_items(quantity,cost_price_minor)"
          : "*, parties(name)",
      )
      .eq("business_id", data.business_id)
      .order("issued_at", { ascending: false });
    let purQ = client
      .from("purchases")
      .select("*, parties(name)")
      .eq("business_id", data.business_id)
      .order("billed_at", { ascending: false });
    let expQ = client
      .from("business_expenses")
      .select("*, expense_categories(name)")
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

    const [
      { data: sales },
      { data: purchases },
      { data: expenses },
      { data: products },
      { data: parties },
      { data: movements },
      { data: accTx },
    ] = await Promise.all([
      salesQ,
      purQ,
      expQ,
      client
        .from("products")
        .select("*")
        .eq("business_id", data.business_id)
        .eq("is_archived", false),
      client
        .from("parties")
        .select("*")
        .eq("business_id", data.business_id)
        .eq("is_archived", false),
      client
        .from("stock_movements")
        .select("*, products(name, unit)")
        .eq("business_id", data.business_id)
        .order("created_at", { ascending: false })
        .limit(100),
      client
        .from("account_transactions")
        .select("*, business_accounts!account_transactions_account_id_fkey(name)")
        .eq("business_id", data.business_id)
        .order("occurred_at", { ascending: false })
        .limit(100),
    ]);

    const salesRows = (sales ?? []) as SaleRecord[];
    const purRows = (purchases ?? []) as PurchaseRecord[];
    const expRows = (expenses ?? []) as BusinessExpenseRecord[];
    const prodRows = (products ?? []) as ProductRecord[];
    const partyRows = (parties ?? []) as PartyRecord[];

    const pnl = computeProfitAndLoss({
      sales: salesRows.map((s) => {
        const items = (
          s as SaleRecord & { sales_items?: { quantity: number; cost_price_minor: number }[] }
        ).sales_items;
        return {
          totalMinor: Number(s.total_minor),
          taxMinor: Number(s.tax_minor),
          status: s.status,
          cogsMinor: items?.length
            ? items.reduce(
                (sum, item) =>
                  sum + Math.round(Number(item.quantity) * Number(item.cost_price_minor)),
                0,
              )
            : undefined,
        };
      }),
      purchases: purRows.map((p) => ({ totalMinor: p.total_minor, status: p.status })),
      expenses: expRows.map((e) => ({ amountMinor: e.amount_minor })),
    });
    const valuation = computeInventoryValuation(
      prodRows.map((p) => ({
        id: p.id,
        name: p.name,
        currentStock: Number(p.current_stock),
        purchasePriceMinor: p.purchase_price_minor,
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
      movements: movements ?? [],
      cashFlow: accTx ?? [],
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
      .select("*")
      .eq("business_id", data.business_id);
    const cashAcc =
      (accounts ?? []).find((a: BusinessAccountRecord) => a.account_type === "cash") ??
      accounts?.[0];

    const { data: cust } = await client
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

    const { data: sup } = await client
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

    const { data: prod1 } = await client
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
      .select()
      .single();

    const { data: prod2 } = await client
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
      .select()
      .single();

    if (sup && prod1) {
      await client.rpc("record_business_purchase", {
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
    }

    if (cust && prod1 && prod2) {
      await client.rpc("record_business_sale", {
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
    }

    await client.from("business_expenses").insert({
      business_id: data.business_id,
      account_id: cashAcc?.id ?? null,
      title: "Shop Electricity & Internet",
      amount_minor: 450000,
      payment_method: "cash",
      vendor_name: "NEA / ISP",
      created_by: context.userId,
    });

    return { ok: true };
  });
