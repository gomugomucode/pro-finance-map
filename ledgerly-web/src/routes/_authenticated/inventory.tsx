import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adjustProductStock, createProduct, listProducts } from "@/lib/finance.functions";
import { computeInventoryValuation, formatNepaliNumber } from "@/lib/business-accounting";
import { toMinor } from "@/lib/money";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { ArrowUpDown, Loader2, Plus } from "lucide-react";

export const Route = createFileRoute("/_authenticated/inventory")({
  component: InventoryRoute,
});

function InventoryRoute() {
  const [addOpen, setAddOpen] = useState(false);

  return (
    <BusinessPageShell
      title="Inventory & Stock"
      subtitle="Manage products, SKU/barcodes, pricing tiers, stock thresholds, and movement history."
      requiredPermission="inventory:read"
      actions={
        <Button size="sm" onClick={() => setAddOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Add Product
        </Button>
      }
    >
      {({ businessId, currency, can }) => (
        <InventoryContent
          businessId={businessId}
          currency={currency}
          canWrite={can("inventory:write")}
          addOpen={addOpen}
          setAddOpen={setAddOpen}
        />
      )}
    </BusinessPageShell>
  );
}

function InventoryContent({
  businessId,
  currency,
  canWrite,
  addOpen,
  setAddOpen,
}: {
  businessId: string;
  currency: string;
  canWrite: boolean;
  addOpen: boolean;
  setAddOpen: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [adjustProd, setAdjustProd] = useState<any | null>(null);
  const [adjDir, setAdjDir] = useState<"in" | "out">("in");
  const [adjQty, setAdjQty] = useState("1");
  const [adjNote, setAdjNote] = useState("");

  // New product form
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [unit, setUnit] = useState("pcs");
  const [categoryId, setCategoryId] = useState("none");
  const [purchasePrice, setPurchasePrice] = useState("0");
  const [sellingPrice, setSellingPrice] = useState("0");
  const [stock, setStock] = useState("0");
  const [minThreshold, setMinThreshold] = useState("5");

  const { data } = useQuery({
    queryKey: ["business_products", businessId],
    queryFn: () => listProducts({ data: { business_id: businessId } }),
  });

  const products = data?.products ?? [];
  const categories = data?.categories ?? [];
  const movements = data?.movements ?? [];

  const valuation = computeInventoryValuation(
    products.map((p) => ({
      id: p.id,
      name: p.name,
      currentStock: Number(p.current_stock),
      purchasePriceMinor: p.purchase_price_minor,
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
          purchase_price_minor: toMinor(Number(purchasePrice) || 0),
          selling_price_minor: toMinor(Number(sellingPrice) || 0),
          current_stock: Number(stock) || 0,
          min_stock_threshold: Number(minThreshold) || 0,
          tax_rate_bps: 0,
          track_inventory: true,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_products", businessId] });
      toast.success("Product added to inventory!");
      setAddOpen(false);
      setName("");
      setSku("");
      setBarcode("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to create product"),
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      adjustProductStock({
        data: {
          business_id: businessId,
          product_id: adjustProd.id,
          direction: adjDir,
          quantity: Number(adjQty),
          note: adjNote || null,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_products", businessId] });
      toast.success("Stock adjusted.");
      setAdjustProd(null);
      setAdjNote("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Adjustment failed"),
  });

  const filtered = products.filter((p) => {
    const matchText =
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.sku ?? "").toLowerCase().includes(search.toLowerCase()) ||
      (p.barcode ?? "").toLowerCase().includes(search.toLowerCase());
    const isLow = Number(p.current_stock) <= Number(p.min_stock_threshold);
    return matchText && (!lowStockOnly || isLow);
  });

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card-elevated p-4">
          <div className="text-xs text-muted-foreground">Total Products</div>
          <div className="mt-1 text-xl font-bold tabular">{valuation.totalProducts}</div>
        </div>
        <div className="card-elevated p-4">
          <div className="text-xs text-muted-foreground">Cost Valuation</div>
          <div className="mt-1 text-xl font-bold tabular">
            {formatNepaliNumber(valuation.totalCostValueMinor, currency)}
          </div>
        </div>
        <div className="card-elevated p-4">
          <div className="text-xs text-muted-foreground">Retail Value</div>
          <div className="mt-1 text-xl font-bold tabular text-primary">
            {formatNepaliNumber(valuation.totalRetailValueMinor, currency)}
          </div>
        </div>
        <div className="card-elevated p-4">
          <div className="text-xs text-muted-foreground">Low / Out of Stock</div>
          <div className="mt-1 text-xl font-bold tabular text-warning">
            {valuation.lowStockCount + valuation.outOfStockCount}
          </div>
        </div>
      </div>

      <Tabs defaultValue="products">
        <TabsList>
          <TabsTrigger value="products">Product Catalog</TabsTrigger>
          <TabsTrigger value="movements">Stock Movements</TabsTrigger>
        </TabsList>

        <TabsContent value="products" className="space-y-4 mt-4">
          <div className="flex flex-wrap items-center gap-3">
            <Input
              placeholder="Search name, SKU, or barcode..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-xs"
            />
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
              />
              Low-stock items only
            </label>
          </div>

          <div className="card-elevated overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="p-3.5">Product</th>
                  <th className="p-3.5">SKU / Barcode</th>
                  <th className="p-3.5 text-right">Purchase Price</th>
                  <th className="p-3.5 text-right">Selling Price</th>
                  <th className="p-3.5 text-right">Stock</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-xs text-muted-foreground">
                      No products found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((p) => {
                    const isLow = Number(p.current_stock) <= Number(p.min_stock_threshold);
                    return (
                      <tr key={p.id} className="border-b border-border/60 hover:bg-muted/30">
                        <td className="p-3.5">
                          <div className="font-semibold">{p.name}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {p.product_categories?.name || "Uncategorized"}
                          </div>
                        </td>
                        <td className="p-3.5 text-xs font-mono text-muted-foreground">
                          {p.sku || "—"} {p.barcode ? `/ ${p.barcode}` : ""}
                        </td>
                        <td className="p-3.5 text-right font-mono">
                          {formatNepaliNumber(p.purchase_price_minor, currency)}
                        </td>
                        <td className="p-3.5 text-right font-mono font-semibold">
                          {formatNepaliNumber(p.selling_price_minor, currency)}
                        </td>
                        <td className="p-3.5 text-right">
                          <Badge
                            variant="outline"
                            className={isLow ? "border-warning/50 text-warning" : "border-primary/40 text-primary"}
                          >
                            {p.current_stock} {p.unit}
                          </Badge>
                        </td>
                        <td className="p-3.5 text-right">
                          {canWrite && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setAdjustProd(p)}
                              className="text-xs h-7"
                            >
                              <ArrowUpDown className="mr-1 h-3 w-3" /> Adjust
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="movements" className="mt-4">
          <div className="card-elevated overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="p-3.5">Date</th>
                  <th className="p-3.5">Product</th>
                  <th className="p-3.5">Type</th>
                  <th className="p-3.5 text-right">Qty</th>
                  <th className="p-3.5">Note</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m: any) => (
                  <tr key={m.id} className="border-b border-border/60">
                    <td className="p-3.5 text-xs text-muted-foreground">
                      {new Date(m.created_at).toLocaleString()}
                    </td>
                    <td className="p-3.5 font-medium">{m.products?.name || "—"}</td>
                    <td className="p-3.5">
                      <Badge variant="outline" className="text-[11px]">{m.movement_type}</Badge>
                    </td>
                    <td className="p-3.5 text-right font-mono font-semibold">
                      {m.quantity} {m.products?.unit || ""}
                    </td>
                    <td className="p-3.5 text-xs text-muted-foreground">{m.note || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>

      {/* Add Product Dialog */}
      <Dialog open={addOpen && canWrite} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Inventory Product</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Product Name *</Label>
              <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Basmati Rice 25kg" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>SKU</Label>
                <Input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="RICE-25" />
              </div>
              <div className="space-y-1">
                <Label>Barcode</Label>
                <Input value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="890..." />
              </div>
              <div className="space-y-1">
                <Label>Unit</Label>
                <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="pcs / kg / box" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Purchase Price</Label>
                <Input type="number" step="0.01" min="0" value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Selling Price</Label>
                <Input type="number" step="0.01" min="0" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label>Opening Stock</Label>
                <Input type="number" step="0.001" min="0" value={stock} onChange={(e) => setStock(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Low Stock Alert</Label>
                <Input type="number" step="0.001" min="0" value={minThreshold} onChange={(e) => setMinThreshold(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Category</Label>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Uncategorized</SelectItem>
                    {categories.map((c: any) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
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
        </DialogContent>
      </Dialog>

      {/* Adjust Stock Dialog */}
      <Dialog open={Boolean(adjustProd)} onOpenChange={(o) => !o && setAdjustProd(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Adjust Stock: {adjustProd?.name}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              adjustMutation.mutate();
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Direction</Label>
                <Select value={adjDir} onValueChange={(v: "in" | "out") => setAdjDir(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="in">Add Stock (+)</SelectItem>
                    <SelectItem value="out">Reduce Stock (-)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Quantity</Label>
                <Input type="number" step="0.001" min="0.001" value={adjQty} onChange={(e) => setAdjQty(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Reason / Note</Label>
              <Input value={adjNote} onChange={(e) => setAdjNote(e.target.value)} placeholder="Damaged, physical recount, etc." />
            </div>
            <Button type="submit" disabled={adjustMutation.isPending} className="w-full">
              Apply Adjustment
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
