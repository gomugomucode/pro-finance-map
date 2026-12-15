import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createSale,
  listBusinessAccounts,
  listParties,
  listProducts,
  listSales,
  returnSale,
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
import { Loader2, Plus, Printer, RotateCcw, Trash2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/sales")({
  component: SalesRoute,
});

function SalesRoute() {
  const [createOpen, setCreateOpen] = useState(false);

  return (
    <BusinessPageShell
      title="Sales & Invoices"
      subtitle="Create multi-item invoices, calculate taxes/discounts, track partial payments, and handle returns."
      requiredPermission="sales:read"
      actions={
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> New Invoice
        </Button>
      }
    >
      {({ businessId, currency, can }) => (
        <SalesContent
          businessId={businessId}
          currency={currency}
          canWrite={can("sales:write")}
          canReturn={can("sales:return")}
          createOpen={createOpen}
          setCreateOpen={setCreateOpen}
        />
      )}
    </BusinessPageShell>
  );
}

interface DraftLine {
  product_id: string;
  item_name: string;
  quantity: number;
  unit_price: string;
  discount: string;
  tax_pct: string;
}

function SalesContent({
  businessId,
  currency,
  canWrite,
  canReturn,
  createOpen,
  setCreateOpen,
}: {
  businessId: string;
  currency: string;
  canWrite: boolean;
  canReturn: boolean;
  createOpen: boolean;
  setCreateOpen: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [printSale, setPrintSale] = useState<any | null>(null);

  const salesQuery = useQuery({
    queryKey: ["business_sales", businessId],
    queryFn: () => listSales({ data: { business_id: businessId } }),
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

  const sales = salesQuery.data ?? [];
  const customers = (partiesQuery.data ?? []).filter((p) => p.type === "customer" || p.type === "both");
  const products = productsQuery.data?.products ?? [];
  const accounts = accountsQuery.data?.accounts ?? [];

  // Invoice builder state
  const [partyId, setPartyId] = useState<string>("walkin");
  const [saleType, setSaleType] = useState<"invoice" | "quotation">("invoice");
  const [discountMajor, setDiscountMajor] = useState("0");
  const [paidMajor, setPaidMajor] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [accountId, setAccountId] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([
    { product_id: "", item_name: "", quantity: 1, unit_price: "0", discount: "0", tax_pct: "13" },
  ]);

  const preview = useMemo(() => {
    try {
      return computeInvoiceTotals(
        lines.map((l) => ({
          productId: l.product_id || null,
          itemName: l.item_name || "Item",
          quantity: Number(l.quantity) || 1,
          unitPriceMinor: toMinor(Number(l.unit_price) || 0),
          discountMinor: toMinor(Number(l.discount) || 0),
          taxRateBps: Math.round((Number(l.tax_pct) || 0) * 100),
        })),
        {
          invoiceDiscountMinor: toMinor(Number(discountMajor) || 0),
          paidMinor: Math.min(
            toMinor(Number(paidMajor) || 0),
            Number.MAX_SAFE_INTEGER,
          ),
        },
      );
    } catch {
      return null;
    }
  }, [lines, discountMajor, paidMajor]);

  const createMutation = useMutation({
    mutationFn: () =>
      createSale({
        data: {
          business_id: businessId,
          party_id: partyId === "walkin" ? null : partyId,
          sale_type: saleType,
          discount_minor: toMinor(Number(discountMajor) || 0),
          paid_minor: toMinor(Number(paidMajor) || 0),
          payment_method: paymentMethod,
          account_id: accountId || accounts[0]?.id || null,
          notes: notes || null,
          items: lines.map((l) => ({
            product_id: l.product_id || null,
            item_name: l.item_name,
            quantity: Number(l.quantity),
            unit_price_minor: toMinor(Number(l.unit_price) || 0),
            discount_minor: toMinor(Number(l.discount) || 0),
            tax_rate_bps: Math.round((Number(l.tax_pct) || 0) * 100),
          })),
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_sales", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_dashboard", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_products", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_parties", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] });
      toast.success("Sale recorded and inventory/ledger updated!");
      setCreateOpen(false);
      setLines([{ product_id: "", item_name: "", quantity: 1, unit_price: "0", discount: "0", tax_pct: "13" }]);
      setPaidMajor("0");
      setDiscountMajor("0");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save sale"),
  });

  const returnMutation = useMutation({
    mutationFn: (saleId: string) =>
      returnSale({ data: { business_id: businessId, sale_id: saleId, note: "Customer return" } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_sales", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_dashboard", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_products", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_parties", businessId] });
      toast.success("Sales return processed; stock & party ledger reversed.");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Return failed"),
  });

  const filtered = sales.filter((s: any) => {
    const matchStatus = statusFilter === "all" || s.status === statusFilter;
    const matchSearch =
      !search ||
      s.invoice_number.toLowerCase().includes(search.toLowerCase()) ||
      (s.parties?.name ?? "").toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchSearch;
  });

  const handleSelectProduct = (idx: number, prodId: string) => {
    const prod = products.find((p) => p.id === prodId);
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx && prod
          ? {
              ...l,
              product_id: prod.id,
              item_name: prod.name,
              unit_price: (prod.selling_price_minor / 100).toString(),
              tax_pct: (prod.tax_rate_bps / 100).toString(),
            }
          : l,
      ),
    );
  };

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 no-print">
        <Input
          placeholder="Search invoice # or customer..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="paid">Paid</SelectItem>
            <SelectItem value="partial">Partial</SelectItem>
            <SelectItem value="unpaid">Unpaid</SelectItem>
            <SelectItem value="returned">Returned</SelectItem>
            <SelectItem value="draft">Quotation</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <div className="card-elevated overflow-x-auto no-print">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="p-3.5">Invoice #</th>
              <th className="p-3.5">Customer</th>
              <th className="p-3.5">Date</th>
              <th className="p-3.5 text-right">Total</th>
              <th className="p-3.5 text-right">Paid</th>
              <th className="p-3.5 text-right">Due</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-muted-foreground text-xs">
                  No sales invoices found. Create your first invoice to update stock & customer ledgers.
                </td>
              </tr>
            ) : (
              filtered.map((s: any) => (
                <tr key={s.id} className="border-b border-border/60 hover:bg-muted/30">
                  <td className="p-3.5 font-mono font-semibold">{s.invoice_number}</td>
                  <td className="p-3.5">{s.parties?.name || "Walk-in Customer"}</td>
                  <td className="p-3.5 text-xs text-muted-foreground">
                    {new Date(s.issued_at).toLocaleDateString()}
                  </td>
                  <td className="p-3.5 text-right font-mono font-semibold">
                    {formatNepaliNumber(s.total_minor, currency)}
                  </td>
                  <td className="p-3.5 text-right font-mono text-primary">
                    {formatNepaliNumber(s.paid_minor, currency)}
                  </td>
                  <td className="p-3.5 text-right font-mono text-destructive">
                    {formatNepaliNumber(s.due_minor, currency)}
                  </td>
                  <td className="p-3.5">
                    <Badge variant="outline" className="capitalize text-[11px]">
                      {s.status}
                    </Badge>
                  </td>
                  <td className="p-3.5 text-right space-x-1">
                    <Button size="icon" variant="ghost" title="Print / PDF Invoice" onClick={() => setPrintSale(s)}>
                      <Printer className="h-4 w-4" />
                    </Button>
                    {canReturn && s.status !== "returned" && s.sale_type === "invoice" && (
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Process Sales Return"
                        onClick={() => {
                          if (window.confirm(`Process sales return for ${s.invoice_number}?`)) {
                            returnMutation.mutate(s.id);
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

      {/* Create Invoice Dialog */}
      <Dialog open={createOpen && canWrite} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Sales Invoice / Quotation</DialogTitle>
          </DialogHeader>

          <form
            className="space-y-4 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Customer</Label>
                <Select value={partyId} onValueChange={setPartyId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="walkin">Walk-in Customer</SelectItem>
                    {customers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Document Type</Label>
                <Select value={saleType} onValueChange={(v: "invoice" | "quotation") => setSaleType(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="invoice">Tax Invoice (Updates Stock)</SelectItem>
                    <SelectItem value="quotation">Quotation (Draft)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Deposit Account</Label>
                <Select value={accountId || accounts[0]?.id || ""} onValueChange={setAccountId}>
                  <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                  <SelectContent>
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Line Items</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      { product_id: "", item_name: "", quantity: 1, unit_price: "0", discount: "0", tax_pct: "13" },
                    ])
                  }
                >
                  + Add Line
                </Button>
              </div>

              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-end rounded-xl border border-border p-2.5">
                  <div className="col-span-12 sm:col-span-4 space-y-1">
                    <span className="text-[11px] text-muted-foreground">Product / Item</span>
                    <Select value={line.product_id} onValueChange={(val) => handleSelectProduct(idx, val)}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Pick inventory item" /></SelectTrigger>
                      <SelectContent>
                        {products.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name} (Stock: {p.current_stock})
                          </SelectItem>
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
                  <div className="col-span-3 sm:col-span-2 space-y-1">
                    <span className="text-[11px] text-muted-foreground">Qty</span>
                    <Input
                      type="number"
                      step="0.001"
                      min="0.001"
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
                    <span className="text-[11px] text-muted-foreground">Rate</span>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.unit_price}
                      onChange={(e) =>
                        setLines((prev) => prev.map((x, i) => (i === idx ? { ...x, unit_price: e.target.value } : x)))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2 space-y-1">
                    <span className="text-[11px] text-muted-foreground">Tax %</span>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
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
                <Label>Extra Discount</Label>
                <Input type="number" step="0.01" min="0" value={discountMajor} onChange={(e) => setDiscountMajor(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Paid Amount Now</Label>
                <Input type="number" step="0.01" min="0" value={paidMajor} onChange={(e) => setPaidMajor(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Payment Method</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                    <SelectItem value="qr_wallet">QR / Digital Wallet</SelectItem>
                    <SelectItem value="credit">Credit (Pay Later)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {preview && (
              <div className="rounded-xl border border-border bg-surface p-4 text-xs grid sm:grid-cols-4 gap-2">
                <div>Subtotal: <strong className="font-mono">{formatNepaliNumber(preview.subtotalMinor, currency)}</strong></div>
                <div>Tax: <strong className="font-mono">{formatNepaliNumber(preview.taxMinor, currency)}</strong></div>
                <div>Total: <strong className="font-mono text-primary">{formatNepaliNumber(preview.totalMinor, currency)}</strong></div>
                <div>Due: <strong className="font-mono text-destructive">{formatNepaliNumber(preview.dueMinor, currency)}</strong></div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional invoice note" />
            </div>

            <Button type="submit" disabled={createMutation.isPending} className="w-full">
              {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save {saleType === "quotation" ? "Quotation" : "Sales Invoice"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Print / PDF Invoice Preview Dialog */}
      <Dialog open={Boolean(printSale)} onOpenChange={(o) => !o && setPrintSale(null)}>
        <DialogContent className="sm:max-w-2xl">
          {printSale && (
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-border pb-4">
                <div>
                  <h2 className="text-xl font-bold">{printSale.invoice_number}</h2>
                  <p className="text-xs text-muted-foreground">
                    Issued: {new Date(printSale.issued_at).toLocaleString()}
                  </p>
                  <p className="text-sm font-medium mt-1">
                    Customer: {printSale.parties?.name || "Walk-in Customer"}
                  </p>
                </div>
                <Button size="sm" className="no-print" onClick={() => window.print()}>
                  <Printer className="mr-1.5 h-4 w-4" /> Print / Save PDF
                </Button>
              </div>

              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="py-2">Item</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Rate</th>
                    <th className="py-2 text-right">Tax</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(printSale.sales_items ?? []).map((it: any) => (
                    <tr key={it.id} className="border-b border-border/50">
                      <td className="py-2 font-medium">{it.item_name}</td>
                      <td className="py-2 text-right font-mono">{it.quantity}</td>
                      <td className="py-2 text-right font-mono">{formatNepaliNumber(it.unit_price_minor, currency)}</td>
                      <td className="py-2 text-right font-mono">{formatNepaliNumber(it.tax_minor, currency)}</td>
                      <td className="py-2 text-right font-mono font-semibold">{formatNepaliNumber(it.line_total_minor, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="ml-auto max-w-xs space-y-1 text-xs">
                <div className="flex justify-between"><span>Subtotal:</span><span className="font-mono">{formatNepaliNumber(printSale.subtotal_minor, currency)}</span></div>
                <div className="flex justify-between"><span>Discount:</span><span className="font-mono">-{formatNepaliNumber(printSale.discount_minor, currency)}</span></div>
                <div className="flex justify-between"><span>Tax:</span><span className="font-mono">{formatNepaliNumber(printSale.tax_minor, currency)}</span></div>
                <div className="flex justify-between border-t border-border pt-1.5 font-bold text-sm"><span>Grand Total:</span><span className="font-mono">{formatNepaliNumber(printSale.total_minor, currency)}</span></div>
                <div className="flex justify-between text-primary"><span>Paid:</span><span className="font-mono">{formatNepaliNumber(printSale.paid_minor, currency)}</span></div>
                <div className="flex justify-between text-destructive"><span>Balance Due:</span><span className="font-mono">{formatNepaliNumber(printSale.due_minor, currency)}</span></div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
