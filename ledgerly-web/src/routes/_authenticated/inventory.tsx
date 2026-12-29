import { useProfile } from "@/hooks/useProfile";
import { useBusinessWrite } from "@/hooks/useBusinessWrite";
import { PendingBusinessWrite } from "@/components/PendingBusinessWrite";
import { createFileRoute } from "@tanstack/react-router";
import { validateCreateSearch } from "@/lib/business-workflows";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createProduct,
  createProductCategory,
  listProducts,
  updateProduct,
} from "@/lib/finance.functions";
import { computeInventoryValuation, formatNepaliNumber } from "@/lib/business-accounting";
import { parsePosMoney as parseMoneyInput } from "@/lib/pos-checkout";
import { InventoryImportDialog } from "@/components/InventoryImportDialog";
import { BarcodeLabelDialog } from "@/components/BarcodeLabelDialog";
import type { LabelProduct } from "@/lib/barcode-labels";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { DataColumn, DataTable, KpiCard, StatusBadge } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { ArrowUpDown, Loader2, Package, Pencil, Plus, Printer } from "lucide-react";

export const Route = createFileRoute("/_authenticated/inventory")({
  validateSearch: validateCreateSearch,
  component: InventoryRoute,
});

function InventoryRoute() {
  const { profile } = useProfile();
  const { create } = Route.useSearch();
  const navigate = Route.useNavigate();
  const addOpen = create === true;
  const setAddOpen = (value: boolean) => {
    void navigate({ search: value ? { create: true } : {}, replace: true });
  };

  return (
    <BusinessPageShell
      title="Inventory & Stock"
      subtitle="Manage products, SKU/barcodes, stock valuation, adjustments, and movement history."
      requiredPermission="inventory:read"
      actionPermission="inventory:write"
      actions={
        <Button size="sm" onClick={() => setAddOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Add Product
        </Button>
      }
    >
      {({ businessId, currency, can }) =>
        profile?.id ? (
          <InventoryContent
            userId={profile.id}
            key={profile.id + businessId}
            businessId={businessId}
            currency={currency}
            canWrite={can("inventory:write")}
            addOpen={addOpen}
            setAddOpen={setAddOpen}
          />
        ) : (
          <p role="status">Checking signed-in user…</p>
        )
      }
    </BusinessPageShell>
  );
}

function InventoryContent({
  userId,
  businessId,
  currency,
  canWrite,
  addOpen,
  setAddOpen,
}: {
  userId: string;
  businessId: string;
  currency: string;
  canWrite: boolean;
  addOpen: boolean;
  setAddOpen: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const stockQueue = useBusinessWrite(userId, businessId, "stock");
  const invalidatePosted = async () => {
    await queryClient.invalidateQueries({ predicate: (q) => q.queryKey.includes(businessId) });
  };
  const [importOpen, setImportOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [adjustProd, setAdjustProd] = useState<any | null>(null);
  const [labelProd, setLabelProd] = useState<LabelProduct | null>(null);
  const [editProd, setEditProd] = useState<any | null>(null);
  const [newCatName, setNewCatName] = useState("");
  const [adjDir, setAdjDir] = useState<"in" | "out">("in");
  const [adjQty, setAdjQty] = useState("1");
  const [adjNote, setAdjNote] = useState("");

  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [unit, setUnit] = useState("pcs");
  const [categoryId, setCategoryId] = useState("none");
  const [purchasePrice, setPurchasePrice] = useState("0");
  const [sellingPrice, setSellingPrice] = useState("0");
  const [wholesalePrice, setWholesalePrice] = useState("");
  const [mrp, setMrp] = useState("");
  const [taxPct, setTaxPct] = useState("0");
  const [stock, setStock] = useState("0");
  const [minThreshold, setMinThreshold] = useState("5");

  const { data, isLoading } = useQuery({
    queryKey: ["business_products", businessId],
    queryFn: () => listProducts({ data: { business_id: businessId } }),
  });

  const products = data?.products ?? [];
  const canViewCosts = data?.canViewCosts === true;
  const categories = data?.categories ?? [];
  const movements = data?.movements ?? [];

  const valuation = computeInventoryValuation(
    products.map((p) => ({
      id: p.id,
      name: p.name,
      currentStock: Number(p.current_stock),
      purchasePriceMinor: p.purchase_price_minor ?? 0,
      sellingPriceMinor: p.selling_price_minor,
      minStockThreshold: Number(p.min_stock_threshold),
    })),
  );

  const createMutation = useMutation({
    mutationFn: () =>
      createProduct({
        data: {
          business_id: businessId,
          category_id: categoryId === "none" ? null : categoryId,
          name,
          sku: sku || null,
          barcode: barcode || null,
          unit,
          purchase_price_minor: parseMoneyInput(purchasePrice),
          selling_price_minor: parseMoneyInput(sellingPrice),
          wholesale_price_minor: wholesalePrice.trim() ? parseMoneyInput(wholesalePrice) : null,
          mrp_minor: mrp.trim() ? parseMoneyInput(mrp) : null,
          current_stock: Number(stock) || 0,
          min_stock_threshold: Number(minThreshold) || 0,
          tax_rate_bps: parseMoneyInput(taxPct),
          track_inventory: true,
        },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["business_products", businessId] }),
        queryClient.invalidateQueries({ queryKey: ["pos_catalog", businessId] }),
      ]);
      toast.success("Product added to inventory.");
      setAddOpen(false);
      setName("");
      setSku("");
      setBarcode("");
      setPurchasePrice("0");
      setSellingPrice("0");
      setWholesalePrice("");
      setMrp("");
      setTaxPct("0");
      setUnit("pcs");
      setStock("0");
      setMinThreshold("5");
      setCategoryId("none");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to create product"),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      updateProduct({
        data: {
          business_id: businessId,
          product_id: editProd.id,
          category_id: editProd.category_id === "none" ? null : editProd.category_id,
          name: editProd.name,
          sku: editProd.sku || null,
          barcode: editProd.barcode || null,
          unit: editProd.unit,
          ...(canViewCosts
            ? { purchase_price_minor: parseMoneyInput(editProd.purchaseMajor) }
            : {}),
          selling_price_minor: parseMoneyInput(editProd.sellingMajor),
          wholesale_price_minor: editProd.wholesaleMajor.trim()
            ? parseMoneyInput(editProd.wholesaleMajor)
            : null,
          mrp_minor: editProd.mrpMajor.trim() ? parseMoneyInput(editProd.mrpMajor) : null,
          tax_rate_bps: parseMoneyInput(editProd.taxPct),
          min_stock_threshold: Number(editProd.min_stock_threshold) || 0,
        },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["business_products", businessId] }),
        queryClient.invalidateQueries({ queryKey: ["pos_catalog", businessId] }),
      ]);
      toast.success("Product updated.");
      setEditProd(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Update failed"),
  });

  const adjustMutation = useMutation({
    networkMode: "always",
    mutationFn: () =>
      stockQueue.submit({
        business_id: businessId,
        product_id: adjustProd.id,
        direction: adjDir,
        quantity: Number(adjQty),
        note: adjNote || null,
      }),
    onSuccess: async (result) => {
      if (!result) {
        toast.info("Saved in this tab; sync after reconnecting.");
        setAdjustProd(null);
        return;
      }
      await invalidatePosted();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["business_products", businessId] }),
        queryClient.invalidateQueries({ queryKey: ["pos_catalog", businessId] }),
      ]);
      toast.success("Stock adjusted.");
      setAdjustProd(null);
      setAdjNote("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Adjustment failed"),
  });

  const catMutation = useMutation({
    mutationFn: () =>
      createProductCategory({ data: { business_id: businessId, name: newCatName } }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["business_products", businessId] }),
        queryClient.invalidateQueries({ queryKey: ["pos_catalog", businessId] }),
      ]);
      toast.success("Category created.");
      setNewCatName("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  const filtered = products.filter((p) => {
    const matchText =
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.sku ?? "").toLowerCase().includes(search.toLowerCase()) ||
      (p.barcode ?? "").toLowerCase().includes(search.toLowerCase());
    const matchCat = catFilter === "all" || p.category_id === catFilter;
    const isLow = Number(p.current_stock) <= Number(p.min_stock_threshold);
    return matchText && matchCat && (!lowStockOnly || isLow);
  });

  const productColumns: DataColumn<any>[] = [
    {
      key: "name",
      header: "Product",
      sortValue: (p) => p.name,
      render: (p) => (
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-border bg-muted/50 text-xs font-semibold text-muted-foreground">
            {p.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="font-medium truncate">{p.name}</div>
            <div className="text-[11px] text-muted-foreground">
              {p.product_categories?.name || "Uncategorized"}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: "sku",
      header: "SKU / Barcode",
      sortValue: (p) => p.sku || "",
      render: (p) => (
        <span className="font-mono text-xs text-muted-foreground">
          {p.sku || "—"} {p.barcode ? `· ${p.barcode}` : ""}
        </span>
      ),
    },
    {
      key: "purchase",
      header: "Cost Price",
      align: "right",
      sortValue: (p) => (canViewCosts ? p.purchase_price_minor : 0),
      render: (p) => (
        <span className="font-mono">
          {canViewCosts ? formatNepaliNumber(p.purchase_price_minor, currency) : "Restricted"}
        </span>
      ),
    },
    {
      key: "selling",
      header: "Selling Price",
      align: "right",
      sortValue: (p) => p.selling_price_minor,
      render: (p) => (
        <div className="space-y-0.5">
          <span className="font-mono font-semibold">
            {formatNepaliNumber(p.selling_price_minor, currency)}
          </span>
          {p.wholesale_price_minor != null && (
            <div className="text-xs text-muted-foreground">
              Wholesale: {formatNepaliNumber(p.wholesale_price_minor, currency)}
            </div>
          )}
          {p.mrp_minor != null && (
            <div className="text-xs text-muted-foreground">
              MRP: {formatNepaliNumber(p.mrp_minor, currency)}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "stock",
      header: "Stock Status",
      align: "right",
      sortValue: (p) => Number(p.current_stock),
      render: (p) => {
        const qty = Number(p.current_stock);
        const status =
          qty <= 0
            ? "out_of_stock"
            : qty <= Number(p.min_stock_threshold)
              ? "low_stock"
              : "in_stock";
        return <StatusBadge status={status} label={`${qty} ${p.unit}`} />;
      },
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (p) =>
        canWrite ? (
          <div className="inline-flex items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              title="Edit Product"
              onClick={() =>
                setEditProd({
                  ...p,
                  category_id: p.category_id ?? "none",
                  purchaseMajor: (p.purchase_price_minor / 100).toString(),
                  sellingMajor: (p.selling_price_minor / 100).toString(),
                  wholesaleMajor:
                    p.wholesale_price_minor == null
                      ? ""
                      : (p.wholesale_price_minor / 100).toString(),
                  mrpMajor: p.mrp_minor == null ? "" : (p.mrp_minor / 100).toString(),
                  taxPct: (p.tax_rate_bps / 100).toString(),
                })
              }
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              disabled={!stockQueue.ready || !!stockQueue.pending || !!stockQueue.error}
              onClick={() => setAdjustProd(p)}
            >
              <ArrowUpDown className="mr-1 h-3 w-3" /> Adjust
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              title="Print barcode labels"
              aria-label="Print barcode labels"
              disabled={!p.barcode && !p.sku}
              onClick={() => setLabelProd(p)}
            >
              <Printer className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : null,
    },
  ];

  const movementColumns: DataColumn<any>[] = [
    {
      key: "date",
      header: "Date",
      sortValue: (m) => m.created_at,
      render: (m) => (
        <span className="text-xs text-muted-foreground">
          {new Date(m.created_at).toLocaleString()}
        </span>
      ),
    },
    {
      key: "product",
      header: "Product",
      sortValue: (m) => m.products?.name || "",
      render: (m) => <span className="font-medium">{m.products?.name || "—"}</span>,
    },
    {
      key: "type",
      header: "Type",
      sortValue: (m) => m.movement_type,
      render: (m) => (
        <StatusBadge
          status={m.movement_type.includes("in") ? "in_stock" : "returned"}
          label={m.movement_type}
        />
      ),
    },
    {
      key: "qty",
      header: "Quantity",
      align: "right",
      sortValue: (m) => Number(m.quantity),
      render: (m) => (
        <span className="font-mono font-semibold">
          {m.quantity} {m.products?.unit || ""}
        </span>
      ),
    },
    {
      key: "note",
      header: "Note",
      render: (m) => <span className="text-xs text-muted-foreground">{m.note || "—"}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      {canWrite && (
        <PendingBusinessWrite queue={stockQueue} canWrite={canWrite} onSynced={invalidatePosted} />
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Products"
          value={String(valuation.totalProducts)}
          icon={<Package className="h-4 w-4" />}
        />
        <KpiCard
          label="Cost Valuation"
          value={
            canViewCosts
              ? formatNepaliNumber(valuation.totalCostValueMinor, currency)
              : "Restricted"
          }
        />
        <KpiCard
          label="Retail Valuation"
          value={formatNepaliNumber(valuation.totalRetailValueMinor, currency)}
          trendTone="positive"
        />
        <KpiCard
          label="Low / Out of Stock"
          value={String(valuation.lowStockCount + valuation.outOfStockCount)}
          comparison={`${valuation.outOfStockCount} out of stock`}
          trendTone={
            valuation.lowStockCount + valuation.outOfStockCount > 0 ? "negative" : "neutral"
          }
        />
      </div>

      {canWrite && (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
            Import products (CSV / Excel)
          </Button>
        </div>
      )}
      {canWrite && importOpen && (
        <InventoryImportDialog businessId={businessId} onClose={() => setImportOpen(false)} />
      )}
      <Tabs defaultValue="products">
        <TabsList>
          <TabsTrigger value="products">Product Catalog</TabsTrigger>
          <TabsTrigger value="movements">Stock Movements</TabsTrigger>
        </TabsList>

        <TabsContent value="products" className="mt-4">
          <DataTable
            data={filtered}
            columns={productColumns}
            getRowKey={(p) => p.id}
            loading={isLoading}
            searchPlaceholder="Search name, SKU, or barcode..."
            searchValue={search}
            onSearchChange={setSearch}
            emptyIcon={<Package className="h-5 w-5" />}
            emptyTitle="No products in catalog"
            emptyDescription="Add your first product with SKU, pricing, and opening stock threshold."
            emptyAction={
              canWrite ? (
                <Button size="sm" onClick={() => setAddOpen(true)}>
                  <Plus className="mr-1.5 h-4 w-4" /> Add Product
                </Button>
              ) : undefined
            }
            toolbar={
              <>
                <Select value={catFilter} onValueChange={setCatFilter}>
                  <SelectTrigger className="h-11 sm:h-9 w-full sm:w-40 text-xs bg-card">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    {categories.map((c: any) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <label className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 h-11 sm:h-9 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lowStockOnly}
                    onChange={(e) => setLowStockOnly(e.target.checked)}
                    className="h-5 w-5 sm:h-4 sm:w-4"
                  />
                  Low stock only
                </label>
                {canWrite && (
                  <div className="flex w-full sm:w-auto items-center gap-1.5">
                    <Input
                      placeholder="New category..."
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      className="flex-1 sm:w-36 h-11 sm:h-9 text-xs bg-card"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-11 sm:h-9 text-xs shrink-0"
                      disabled={!newCatName.trim() || catMutation.isPending}
                      onClick={() => catMutation.mutate()}
                    >
                      + Category
                    </Button>
                  </div>
                )}
              </>
            }
            mobileCard={(p) => {
              const qty = Number(p.current_stock);
              const status =
                qty <= 0
                  ? "out_of_stock"
                  : qty <= Number(p.min_stock_threshold)
                    ? "low_stock"
                    : "in_stock";
              return (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium break-words">{p.name}</div>
                      <div className="font-mono text-xs text-muted-foreground break-all">
                        {p.sku || "-"} {p.barcode ? `· ${p.barcode}` : ""}
                      </div>
                    </div>
                    <StatusBadge status={status} label={`${qty} ${p.unit}`} />
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-2.5 text-xs">
                    <div>
                      <div className="text-[11px] text-muted-foreground">Cost Price</div>
                      <div className="font-mono">
                        {canViewCosts
                          ? formatNepaliNumber(p.purchase_price_minor, currency)
                          : "Restricted"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-muted-foreground">Selling Price</div>
                      <div className="font-mono font-semibold">
                        {formatNepaliNumber(p.selling_price_minor, currency)}
                      </div>
                    </div>
                  </div>
                  {canWrite && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setEditProd({
                            ...p,
                            category_id: p.category_id ?? "none",
                            purchaseMajor: (p.purchase_price_minor / 100).toString(),
                            sellingMajor: (p.selling_price_minor / 100).toString(),
                            wholesaleMajor:
                              p.wholesale_price_minor == null
                                ? ""
                                : (p.wholesale_price_minor / 100).toString(),
                            mrpMajor: p.mrp_minor == null ? "" : (p.mrp_minor / 100).toString(),
                            taxPct: (p.tax_rate_bps / 100).toString(),
                          })
                        }
                      >
                        <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!stockQueue.ready || !!stockQueue.pending || !!stockQueue.error}
                        onClick={() => setAdjustProd(p)}
                      >
                        <ArrowUpDown className="mr-1.5 h-3.5 w-3.5" /> Adjust Stock
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!p.barcode && !p.sku}
                        onClick={() => setLabelProd(p)}
                      >
                        <Printer className="mr-1.5 h-3.5 w-3.5" /> Labels
                      </Button>
                    </div>
                  )}
                </div>
              );
            }}
          />
        </TabsContent>

        <TabsContent value="movements" className="mt-4">
          <DataTable
            data={movements}
            columns={movementColumns}
            getRowKey={(m) => m.id}
            loading={isLoading}
            emptyTitle="No stock movements yet"
            emptyDescription="Sales, purchases, and manual adjustments will appear here automatically."
            mobileCard={(m) => (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="text-sm font-medium truncate">{m.products?.name || "-"}</div>
                  <div className="text-xs text-muted-foreground truncate">{m.note || "-"}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {new Date(m.created_at).toLocaleString()}
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <StatusBadge
                    status={m.movement_type.includes("in") ? "in_stock" : "returned"}
                    label={m.movement_type}
                  />
                  <div className="font-mono text-xs font-semibold">
                    {m.quantity} {m.products?.unit || ""}
                  </div>
                </div>
              </div>
            )}
          />
        </TabsContent>
      </Tabs>

      {/* Add / Edit Product Slide-Over Drawer */}
      <Sheet open={addOpen && canWrite} onOpenChange={setAddOpen}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader className="border-b border-border pb-4">
            <SheetTitle>Add Inventory Product</SheetTitle>
          </SheetHeader>
          <form
            className="space-y-4 py-4"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <div className="space-y-1.5">
              <Label>Product Name *</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Basmati Rice 25kg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1.5">
                <Label>SKU</Label>
                <Input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="RICE-25" />
              </div>
              <div className="space-y-1.5">
                <Label>Barcode</Label>
                <Input
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="890..."
                />
              </div>
              <div className="space-y-1.5">
                <Label>Unit</Label>
                <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="pcs" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Purchase Price</Label>
                <Input
                  required
                  type="number"
                  step="0.01"
                  min="0"
                  value={purchasePrice}
                  onChange={(e) => setPurchasePrice(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Selling Price</Label>
                <Input
                  required
                  type="number"
                  step="0.01"
                  min="0"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="product-wholesale">Wholesale price</Label>
                <Input
                  id="product-wholesale"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Optional"
                  value={wholesalePrice}
                  onChange={(e) => setWholesalePrice(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="product-mrp">MRP</Label>
                <Input
                  id="product-mrp"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Optional"
                  value={mrp}
                  onChange={(e) => setMrp(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="product-tax">Tax rate (%)</Label>
                <Input
                  id="product-tax"
                  required
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={taxPct}
                  onChange={(e) => setTaxPct(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1.5">
                <Label>Opening Stock</Label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Min Threshold</Label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={minThreshold}
                  onChange={(e) => setMinThreshold(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Uncategorized</SelectItem>
                    {categories.map((c: any) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button type="submit" disabled={createMutation.isPending} className="w-full">
              {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Product
            </Button>
          </form>
        </SheetContent>
      </Sheet>

      <Sheet open={Boolean(editProd)} onOpenChange={(o) => !o && setEditProd(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader className="border-b border-border pb-4">
            <SheetTitle>Edit Product</SheetTitle>
          </SheetHeader>
          {editProd && (
            <form
              className="space-y-4 py-4"
              onSubmit={(e) => {
                e.preventDefault();
                updateMutation.mutate();
              }}
            >
              <div className="space-y-1.5">
                <Label>Product Name *</Label>
                <Input
                  required
                  value={editProd.name}
                  onChange={(e) => setEditProd({ ...editProd, name: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1.5">
                  <Label>SKU</Label>
                  <Input
                    value={editProd.sku ?? ""}
                    onChange={(e) => setEditProd({ ...editProd, sku: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Barcode</Label>
                  <Input
                    value={editProd.barcode ?? ""}
                    onChange={(e) => setEditProd({ ...editProd, barcode: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Unit</Label>
                  <Input
                    value={editProd.unit}
                    onChange={(e) => setEditProd({ ...editProd, unit: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Purchase Price</Label>
                  {canViewCosts ? (
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={editProd.purchaseMajor}
                      onChange={(e) => setEditProd({ ...editProd, purchaseMajor: e.target.value })}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">Restricted</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label>Selling Price</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editProd.sellingMajor}
                    onChange={(e) => setEditProd({ ...editProd, sellingMajor: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-wholesale">Wholesale price</Label>
                  <Input
                    id="edit-wholesale"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Optional"
                    value={editProd.wholesaleMajor}
                    onChange={(e) => setEditProd({ ...editProd, wholesaleMajor: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-mrp">MRP</Label>
                  <Input
                    id="edit-mrp"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Optional"
                    value={editProd.mrpMajor}
                    onChange={(e) => setEditProd({ ...editProd, mrpMajor: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-tax">Tax rate (%)</Label>
                  <Input
                    id="edit-tax"
                    required
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={editProd.taxPct}
                    onChange={(e) => setEditProd({ ...editProd, taxPct: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Min Threshold</Label>
                  <Input
                    type="number"
                    step="0.001"
                    value={editProd.min_stock_threshold}
                    onChange={(e) =>
                      setEditProd({ ...editProd, min_stock_threshold: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <Select
                    value={editProd.category_id}
                    onValueChange={(v) => setEditProd({ ...editProd, category_id: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Uncategorized</SelectItem>
                      {categories.map((c: any) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button type="submit" disabled={updateMutation.isPending} className="w-full">
                Save Changes
              </Button>
            </form>
          )}
        </SheetContent>
      </Sheet>

      {canWrite && labelProd && (
        <BarcodeLabelDialog
          key={labelProd.id}
          product={labelProd}
          currency={currency}
          onClose={() => setLabelProd(null)}
        />
      )}

      <Dialog
        open={
          Boolean(adjustProd) &&
          canWrite &&
          stockQueue.ready &&
          !stockQueue.pending &&
          !stockQueue.error
        }
        onOpenChange={(o) => !o && setAdjustProd(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Adjust Stock — {adjustProd?.name}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              adjustMutation.mutate();
            }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Direction</Label>
                <Select value={adjDir} onValueChange={(v: "in" | "out") => setAdjDir(v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="in">Add Stock (+)</SelectItem>
                    <SelectItem value="out">Reduce Stock (-)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Quantity</Label>
                <Input
                  type="number"
                  step="0.001"
                  min="0.001"
                  value={adjQty}
                  onChange={(e) => setAdjQty(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Reason / Note</Label>
              <Input
                value={adjNote}
                onChange={(e) => setAdjNote(e.target.value)}
                placeholder="Damaged, recount, etc."
              />
            </div>
            <Button
              type="submit"
              disabled={
                adjustMutation.isPending ||
                !stockQueue.ready ||
                !!stockQueue.pending ||
                !!stockQueue.error
              }
              className="w-full"
            >
              Apply Adjustment
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
