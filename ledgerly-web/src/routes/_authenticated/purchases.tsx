import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createPurchase,
  listBusinessAccounts,
  listParties,
  listProducts,
  listPurchases,
  returnPurchase,
} from "@/lib/finance.functions";
import { computeInvoiceTotals, formatNepaliNumber } from "@/lib/business-accounting";
import { toMinor } from "@/lib/money";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, Plus, RotateCcw, Trash2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/purchases")({
  component: PurchasesRoute,
});

function PurchasesRoute() {
  const [open, setOpen] = useState(false);

  return (
    <BusinessPageShell
      title="Purchases & Supplier Bills"
      subtitle="Record stock purchases from suppliers, track partial payments, and process purchase returns."
      requiredPermission="purchases:read"
      actions={
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Record Purchase
        </Button>
      }
    >
      {({ businessId, currency, can }) => (
        <PurchasesContent
          businessId={businessId}
          currency={currency}
          canWrite={can("purchases:write")}
          open={open}
          setOpen={setOpen}
        />
      )}
    </BusinessPageShell>
  );
}

function PurchasesContent({
  businessId,
  currency,
  canWrite,
  open,
  setOpen,
}: {
  businessId: string;
  currency: string;
  canWrite: boolean;
  open: boolean;
  setOpen: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const purchasesQuery = useQuery({
    queryKey: ["business_purchases", businessId],
    queryFn: () => listPurchases({ data: { business_id: businessId } }),
  });
  const partiesQuery = useQuery({
    queryKey: ["business_parties", businessId],
    queryFn: () => listParties({ data: { business_id: businessId } }),
  });
  const productsQuery = useQuery({
    queryKey: ["business_products", businessId],
    queryFn: () => listProducts({ data: { business_id: businessId } }),
  });
  const accountsQuery = useQuery({
    queryKey: ["business_accounts", businessId],
    queryFn: () => listBusinessAccounts({ data: { business_id: businessId } }),
  });

  const purchases = purchasesQuery.data ?? [];
  const suppliers = (partiesQuery.data ?? []).filter((p) => p.type === "supplier" || p.type === "both");
  const products = productsQuery.data?.products ?? [];
  const accounts = accountsQuery.data?.accounts ?? [];

  const [partyId, setPartyId] = useState("cash_supplier");
  const [accountId, setAccountId] = useState("");
  const [discountMajor, setDiscountMajor] = useState("0");
  const [paidMajor, setPaidMajor] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState("bank");
  const [lines, setLines] = useState([
    { product_id: "", item_name: "", quantity: 1, unit_cost: "0", tax_pct: "0" },
  ]);

  const preview = useMemo(() => {
    try {
      return computeInvoiceTotals(
        lines.map((l) => ({
          itemName: l.item_name || "Item",
          quantity: Number(l.quantity) || 1,
          unitPriceMinor: toMinor(Number(l.unit_cost) || 0),
          taxRateBps: Math.round((Number(l.tax_pct) || 0) * 100),
        })),
        {
          invoiceDiscountMinor: toMinor(Number(discountMajor) || 0),
          paidMinor: toMinor(Number(paidMajor) || 0),
        },
      );
    } catch {
      return null;
    }
  }, [lines, discountMajor, paidMajor]);

  const createMutation = useMutation({
    mutationFn: () =>
      createPurchase({
        data: {
          business_id: businessId,
          party_id: partyId === "cash_supplier" ? null : partyId,
          discount_minor: toMinor(Number(discountMajor) || 0),
          paid_minor: toMinor(Number(paidMajor) || 0),
          payment_method: paymentMethod,
          account_id: accountId || accounts[0]?.id || null,
          items: lines.map((l) => ({
            product_id: l.product_id || null,
            item_name: l.item_name,
            quantity: Number(l.quantity),
            unit_cost_minor: toMinor(Number(l.unit_cost) || 0),
            discount_minor: 0,
            tax_rate_bps: Math.round((Number(l.tax_pct) || 0) * 100),
          })),
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_purchases", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_dashboard", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_products", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_parties", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] });
      toast.success("Purchase recorded and inventory increased!");
      setOpen(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save purchase"),
  });

  const returnMutation = useMutation({
    mutationFn: (purchaseId: string) =>
      returnPurchase({ data: { business_id: businessId, purchase_id: purchaseId } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_purchases", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_products", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_parties", businessId] });
      toast.success("Purchase return processed.");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Return failed"),
  });

  return (
    <div className="space-y-5">
      <div className="card-elevated overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="p-3.5">Bill #</th>
              <th className="p-3.5">Supplier</th>
              <th className="p-3.5">Date</th>
              <th className="p-3.5 text-right">Total</th>
              <th className="p-3.5 text-right">Paid</th>
              <th className="p-3.5 text-right">Due</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {purchases.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-muted-foreground text-xs">
                  No purchase bills recorded yet.
                </td>
              </tr>
            ) : (
              purchases.map((p: any) => (
                <tr key={p.id} className="border-b border-border/60 hover:bg-muted/30">
                  <td className="p-3.5 font-mono font-semibold">{p.bill_number}</td>
                  <td className="p-3.5">{p.parties?.name || "Cash Supplier"}</td>
                  <td className="p-3.5 text-xs text-muted-foreground">
                    {new Date(p.billed_at).toLocaleDateString()}
                  </td>
                  <td className="p-3.5 text-right font-mono font-semibold">
                    {formatNepaliNumber(p.total_minor, currency)}
                  </td>
                  <td className="p-3.5 text-right font-mono text-primary">
                    {formatNepaliNumber(p.paid_minor, currency)}
                  </td>
                  <td className="p-3.5 text-right font-mono text-destructive">
                    {formatNepaliNumber(p.due_minor, currency)}
                  </td>
                  <td className="p-3.5">
                    <Badge variant="outline" className="capitalize text-[11px]">
                      {p.status}
                    </Badge>
                  </td>
                  <td className="p-3.5 text-right">
                    {canWrite && p.status !== "returned" && (
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Process Purchase Return"
                        onClick={() => {
                          if (window.confirm(`Return purchase ${p.bill_number}?`)) {
                            returnMutation.mutate(p.id);
                          }
                        }}
                      >
                        <RotateCcw className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={open && canWrite} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Record Purchase Bill</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Supplier</Label>
                <Select value={partyId} onValueChange={setPartyId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash_supplier">Direct / Cash Supplier</SelectItem>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Paid From Account</Label>
                <Select value={accountId || accounts[0]?.id || ""} onValueChange={setAccountId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Purchased Items</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      { product_id: "", item_name: "", quantity: 1, unit_cost: "0", tax_pct: "0" },
                    ])
                  }
                >
                  + Add Item
                </Button>
              </div>
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-end rounded-xl border border-border p-2.5">
                  <div className="col-span-12 sm:col-span-5 space-y-1">
                    <Select
                      value={line.product_id}
                      onValueChange={(val) => {
                        const prod = products.find((p) => p.id === val);
                        setLines((prev) =>
                          prev.map((x, i) =>
                            i === idx && prod
                              ? {
                                  ...x,
                                  product_id: prod.id,
                                  item_name: prod.name,
                                  unit_cost: (prod.purchase_price_minor / 100).toString(),
                                }
                              : x,
                          ),
                        );
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Pick inventory item" /></SelectTrigger>
                      <SelectContent>
                        {products.map((p) => (
                          <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      required
                      value={line.item_name}
                      onChange={(e) =>
                        setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, item_name: e.target.value } : x)))
                      }
                      placeholder="Item name"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2 space-y-1">
                    <span className="text-[11px] text-muted-foreground">Qty</span>
                    <Input
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={line.quantity}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, quantity: Number(e.target.value) } : x)),
                        )
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2 space-y-1">
                    <span className="text-[11px] text-muted-foreground">Unit Cost</span>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.unit_cost}
                      onChange={(e) =>
                        setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, unit_cost: e.target.value } : x)))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-2 space-y-1">
                    <span className="text-[11px] text-muted-foreground">Tax %</span>
                    <Input
                      type="number"
                      min="0"
                      step="0.1"
                      value={line.tax_pct}
                      onChange={(e) =>
                        setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, tax_pct: e.target.value } : x)))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    {lines.length > 1 && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Discount</Label>
                <Input type="number" step="0.01" min="0" value={discountMajor} onChange={(e) => setDiscountMajor(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Paid Now</Label>
                <Input type="number" step="0.01" min="0" value={paidMajor} onChange={(e) => setPaidMajor(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Payment Method</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank">Bank Transfer</SelectItem>
                    <SelectItem value="credit">Credit</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {preview && (
              <div className="rounded-xl border border-border bg-surface p-3 text-xs flex justify-between">
                <span>Total Bill: <strong className="font-mono">{formatNepaliNumber(preview.totalMinor, currency)}</strong></span>
                <span>Payable Due: <strong className="font-mono text-destructive">{formatNepaliNumber(preview.dueMinor, currency)}</strong></span>
              </div>
            )}

            <Button type="submit" disabled={createMutation.isPending} className="w-full">
              {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Purchase Bill
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
