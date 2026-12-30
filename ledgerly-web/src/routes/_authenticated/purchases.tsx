import { BusinessDataState } from "@/components/BusinessDataState";
import { useProfile } from "@/hooks/useProfile";
import { useBusinessWrite } from "@/hooks/useBusinessWrite";
import { PendingBusinessWrite } from "@/components/PendingBusinessWrite";
import { isOverdue, nepalToday } from "@/lib/outstanding-aging";
import { createFileRoute } from "@tanstack/react-router";
import { validateCreateSearch } from "@/lib/business-workflows";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listBusinessAccounts,
  listParties,
  listProducts,
  listPurchases,
  returnPurchase,
} from "@/lib/finance.functions";
import { computeInvoiceTotals, formatNepaliNumber } from "@/lib/business-accounting";
import { toMinor } from "@/lib/money";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { ConfirmDialog, DataColumn, DataTable, KpiCard, StatusBadge } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { HandCoins, Loader2, Plus, RotateCcw, ShoppingBag, Trash2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/purchases")({
  validateSearch: validateCreateSearch,
  component: PurchasesRoute,
});

function PurchasesRoute() {
  const { profile } = useProfile();
  const { create } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [open, setDialogOpen] = useState(create === true);
  useEffect(() => {
    setDialogOpen(create === true);
  }, [create]);
  const setOpen = (value: boolean) => {
    setDialogOpen(value);
    // Updating router search can trigger a network navigation; offline form actions must remain
    // in the already-loaded document. Deep-link search cleanup can wait until online.
    if (navigator.onLine) void navigate({ search: value ? { create: true } : {}, replace: true });
  };

  return (
    <BusinessPageShell
      title="Purchases & Supplier Bills"
      subtitle="Record inventory purchases, track supplier payables, and handle purchase returns."
      requiredPermission="purchases:read"
      actionPermission="purchases:write"
      actions={
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Record Purchase
        </Button>
      }
    >
      {({ businessId, currency, can }) =>
        profile?.id ? (
          <PurchasesContent
            key={profile.id + businessId}
            userId={profile.id}
            businessId={businessId}
            currency={currency}
            canWrite={can("purchases:write")}
            canPay={can("parties:read") && can("parties:write")}
            open={open}
            setOpen={setOpen}
          />
        ) : (
          <p role="status">Checking signed-in user…</p>
        )
      }
    </BusinessPageShell>
  );
}

function PurchasesContent({
  userId,
  businessId,
  currency,
  canWrite,
  canPay,
  open,
  setOpen,
}: {
  userId: string;
  businessId: string;
  currency: string;
  canWrite: boolean;
  canPay: boolean;
  open: boolean;
  setOpen: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const queue = useBusinessWrite(userId, businessId, "purchase");
  const paymentQueue = useBusinessWrite(userId, businessId, "payment");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [confirmReturn, setConfirmReturn] = useState<any | null>(null);
  const [payPurchase, setPayPurchase] = useState<any | null>(null);
  const [payAmt, setPayAmt] = useState("0");
  const [payAcc, setPayAcc] = useState("");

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
  const suppliers = (partiesQuery.data ?? []).filter(
    (p) => p.type === "supplier" || p.type === "both",
  );
  const products = productsQuery.data?.products ?? [];
  const accounts = accountsQuery.data?.accounts ?? [];

  const [partyId, setPartyId] = useState("cash_supplier");
  const [accountId, setAccountId] = useState("");
  const [discountMajor, setDiscountMajor] = useState("0");
  const [paidMajor, setPaidMajor] = useState("0");
  const [dueDate, setDueDate] = useState("");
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

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["business_purchases", businessId] }),
      queryClient.invalidateQueries({ queryKey: ["business_reports", businessId] }),
      queryClient.invalidateQueries({ queryKey: ["business_dashboard", businessId] }),
      queryClient.invalidateQueries({ queryKey: ["business_products", businessId] }),
      queryClient.invalidateQueries({ queryKey: ["business_parties", businessId] }),
      queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] }),
    ]);
  };

  const createMutation = useMutation({
    networkMode: "always",
    mutationFn: () => {
      if (
        lines.some(
          (line) =>
            line.unit_cost.trim() === "" ||
            !Number.isFinite(Number(line.unit_cost)) ||
            Number(line.unit_cost) < 0,
        )
      ) {
        throw new Error("Enter a valid cost for every purchase item.");
      }
      return queue.submit({
        business_id: businessId,
        party_id: partyId === "cash_supplier" ? null : partyId,
        discount_minor: toMinor(Number(discountMajor) || 0),
        paid_minor: toMinor(Number(paidMajor) || 0),
        payment_method: paymentMethod,
        due_date: dueDate || null,
        account_id: accountId || accounts[0]?.id || null,
        items: lines.map((l) => ({
          product_id: l.product_id || null,
          item_name: l.item_name,
          quantity: Number(l.quantity),
          unit_cost_minor: toMinor(Number(l.unit_cost) || 0),
          discount_minor: 0,
          tax_rate_bps: Math.round((Number(l.tax_pct) || 0) * 100),
        })),
      });
    },
    onSuccess: async (result) => {
      if (result) {
        await invalidateAll();
        toast.success("Purchase recorded and inventory increased.");
      } else toast.info("Pending purchase saved in this tab. Sync after reconnecting.");
      setOpen(false);
      setDueDate("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save purchase"),
  });

  const returnMutation = useMutation({
    mutationFn: (purchaseId: string) =>
      returnPurchase({ data: { business_id: businessId, purchase_id: purchaseId } }),
    onSuccess: async () => {
      await invalidateAll();
      toast.success("Purchase return processed.");
      setConfirmReturn(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Return failed"),
  });

  const payMutation = useMutation({
    networkMode: "always",
    mutationFn: () =>
      paymentQueue.submit({
        business_id: businessId,
        party_id: payPurchase.party_id,
        direction: "out",
        purchase_id: payPurchase.id,
        amount_minor: toMinor(Number(payAmt) || 0),
        account_id: payAcc || accounts[0]?.id || null,
        payment_method: "bank",
        note: `Payment for ${payPurchase.bill_number}`,
      }),
    onSuccess: async (result) => {
      if (!result) {
        toast.info("Saved in this tab; sync after reconnecting.");
        setPayPurchase(null);
        return;
      }
      await invalidateAll();
      toast.success("Supplier payment recorded.");
      setPayPurchase(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Payment failed"),
  });

  const valid = purchases.filter((p: any) => p.status !== "returned" && p.status !== "cancelled");
  const totalPur = valid.reduce((s: number, p: any) => s + Number(p.total_minor), 0);
  const totalPaid = valid.reduce((s: number, p: any) => s + Number(p.paid_minor), 0);
  const totalDue = valid.reduce((s: number, p: any) => s + Number(p.due_minor), 0);

  const filtered = purchases.filter((p: any) => {
    const matchStatus =
      statusFilter === "overdue"
        ? isOverdue(p, nepalToday())
        : statusFilter === "all" || p.status === statusFilter;
    const matchSearch =
      !search ||
      p.bill_number.toLowerCase().includes(search.toLowerCase()) ||
      (p.parties?.name ?? "").toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchSearch;
  });

  const columns: DataColumn<any>[] = [
    {
      key: "bill_number",
      header: "Bill #",
      sortValue: (p) => p.bill_number,
      render: (p) => <span className="font-mono font-semibold">{p.bill_number}</span>,
    },
    {
      key: "supplier",
      header: "Supplier",
      sortValue: (p) => p.parties?.name || "Cash Supplier",
      render: (p) =>
        p.parties?.name || <span className="text-muted-foreground">Cash Supplier</span>,
    },
    {
      key: "date",
      header: "Date",
      sortValue: (p) => p.billed_at,
      render: (p) => (
        <span className="text-xs text-muted-foreground">
          {new Date(p.billed_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "due_date",
      header: "Due date",
      sortValue: (p) => p.due_date || "",
      render: (p) => (
        <span
          className={
            isOverdue(p, nepalToday()) ? "text-destructive font-semibold" : "text-muted-foreground"
          }
        >
          {p.due_date || "—"}
          {isOverdue(p, nepalToday()) && <span className="block text-xs">Overdue</span>}
        </span>
      ),
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      sortValue: (p) => Number(p.total_minor),
      render: (p) => (
        <span className="font-mono font-semibold">
          {formatNepaliNumber(p.total_minor, currency)}
        </span>
      ),
    },
    {
      key: "paid",
      header: "Paid",
      align: "right",
      sortValue: (p) => Number(p.paid_minor),
      render: (p) => (
        <span className="font-mono text-success">{formatNepaliNumber(p.paid_minor, currency)}</span>
      ),
    },
    {
      key: "due",
      header: "Payable",
      align: "right",
      sortValue: (p) => Number(p.due_minor),
      render: (p) => (
        <span
          className={`font-mono ${p.due_minor > 0 ? "text-destructive font-medium" : "text-muted-foreground"}`}
        >
          {formatNepaliNumber(p.due_minor, currency)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (p) => p.status,
      render: (p) => <StatusBadge status={p.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (p) => (
        <div className="inline-flex items-center gap-1">
          {canWrite && p.party_id && p.due_minor > 0 && p.status !== "returned" && (
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              title="Pay Supplier"
              disabled={
                !canPay || !paymentQueue.ready || !!paymentQueue.pending || !!paymentQueue.error
              }
              onClick={() => {
                setPayPurchase(p);
                setPayAmt((p.due_minor / 100).toString());
              }}
            >
              <HandCoins className="h-3.5 w-3.5 text-primary" />
            </Button>
          )}
          {canWrite && p.status !== "returned" && (
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              title="Purchase Return"
              onClick={() => setConfirmReturn(p)}
            >
              <RotateCcw className="h-3.5 w-3.5 text-destructive" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  if (purchasesQuery.isError || purchasesQuery.isPending)
    return (
      <BusinessDataState
        label="purchases"
        failed={purchasesQuery.isError}
        retry={() => void purchasesQuery.refetch()}
      />
    );

  return (
    <div className="space-y-6">
      {canPay && (
        <PendingBusinessWrite queue={paymentQueue} canWrite={canPay} onSynced={invalidateAll} />
      )}
      <PendingBusinessWrite queue={queue} canWrite={canWrite} onSynced={invalidateAll} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Purchases"
          value={formatNepaliNumber(totalPur, currency)}
          icon={<ShoppingBag className="h-4 w-4" />}
        />
        <KpiCard
          label="Paid to Suppliers"
          value={formatNepaliNumber(totalPaid, currency)}
          trendTone="positive"
        />
        <KpiCard
          label="Payable Due"
          value={formatNepaliNumber(totalDue, currency)}
          trendTone="negative"
        />
        <KpiCard label="Bills Count" value={String(filtered.length)} />
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        getRowKey={(p) => p.id}
        loading={purchasesQuery.isLoading}
        searchPlaceholder="Search bill # or supplier..."
        searchValue={search}
        onSearchChange={setSearch}
        emptyIcon={<ShoppingBag className="h-5 w-5" />}
        emptyTitle="No purchase bills yet"
        emptyDescription="Record a supplier purchase to increment inventory stock and track payables."
        emptyAction={
          canWrite ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Record Purchase
            </Button>
          ) : undefined
        }
        toolbar={
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-11 sm:h-9 w-full sm:w-36 text-xs bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="paid">Paid</SelectItem>
              <SelectItem value="partial">Partial</SelectItem>
              <SelectItem value="unpaid">Unpaid</SelectItem>
              <SelectItem value="overdue">Overdue</SelectItem>
              <SelectItem value="returned">Returned</SelectItem>
            </SelectContent>
          </Select>
        }
        mobileCard={(p) => (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono text-xs font-semibold">{p.bill_number || "Bill"}</div>
                <div className="text-sm font-medium truncate">{p.parties?.name || "Supplier"}</div>
              </div>
              <StatusBadge status={p.status} />
            </div>
            {p.due_date && (
              <p
                className={
                  isOverdue(p, nepalToday())
                    ? "text-xs text-destructive"
                    : "text-xs text-muted-foreground"
                }
              >
                Due {p.due_date}
                {isOverdue(p, nepalToday()) ? " · Overdue" : ""}
              </p>
            )}
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2.5 text-xs">
              <div>
                <div className="text-[11px] text-muted-foreground">Total</div>
                <div className="font-mono font-semibold">
                  {formatNepaliNumber(p.total_minor, currency)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">Paid</div>
                <div className="font-mono text-success">
                  {formatNepaliNumber(p.paid_minor, currency)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">Payable</div>
                <div
                  className={`font-mono ${p.due_minor > 0 ? "text-destructive font-medium" : "text-muted-foreground"}`}
                >
                  {formatNepaliNumber(p.due_minor, currency)}
                </div>
              </div>
            </div>
            {canWrite && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {p.party_id && p.due_minor > 0 && p.status !== "returned" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={
                      !canPay ||
                      !paymentQueue.ready ||
                      !!paymentQueue.pending ||
                      !!paymentQueue.error
                    }
                    onClick={() => {
                      setPayPurchase(p);
                      setPayAmt((p.due_minor / 100).toString());
                    }}
                  >
                    <HandCoins className="mr-1.5 h-3.5 w-3.5 text-primary" /> Pay Supplier
                  </Button>
                )}
                {p.status !== "returned" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => setConfirmReturn(p)}
                  >
                    <RotateCcw className="mr-1 h-3.5 w-3.5" /> Return
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      />

      <Sheet open={open && canWrite && !queue.pending && !queue.error} onOpenChange={setOpen}>
        <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
          <SheetHeader className="border-b border-border pb-4">
            <SheetTitle>Record Purchase Bill</SheetTitle>
          </SheetHeader>
          <form
            className="space-y-5 py-4"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Supplier</Label>
                <Select value={partyId} onValueChange={setPartyId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash_supplier">Direct / Cash Supplier</SelectItem>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Paid From Account</Label>
                <Select value={accountId || accounts[0]?.id || ""} onValueChange={setAccountId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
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
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-end rounded-xl border border-border bg-muted/20 p-3"
                >
                  <div className="col-span-12 sm:col-span-5 space-y-1.5">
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
                                  unit_cost:
                                    prod.purchase_price_minor == null
                                      ? ""
                                      : (prod.purchase_price_minor / 100).toString(),
                                }
                              : x,
                          ),
                        );
                      }}
                    >
                      <SelectTrigger className="h-11 sm:h-8 text-xs">
                        <SelectValue placeholder="Pick inventory item" />
                      </SelectTrigger>
                      <SelectContent>
                        {products.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      required
                      value={line.item_name}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, item_name: e.target.value } : x)),
                        )
                      }
                      placeholder="Item name"
                      className="h-11 sm:h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-2 space-y-1">
                    <span className="text-[11px] text-muted-foreground">Qty</span>
                    <Input
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={line.quantity}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, quantity: Number(e.target.value) } : x,
                          ),
                        )
                      }
                      className="h-11 sm:h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-2 space-y-1">
                    <span className="text-[11px] text-muted-foreground">Cost</span>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.unit_cost}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, unit_cost: e.target.value } : x)),
                        )
                      }
                      className="h-11 sm:h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-2 space-y-1">
                    <span className="text-[11px] text-muted-foreground">Tax %</span>
                    <Input
                      type="number"
                      min="0"
                      step="0.1"
                      value={line.tax_pct}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, tax_pct: e.target.value } : x)),
                        )
                      }
                      className="h-11 sm:h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-1 flex justify-end">
                    {lines.length > 1 && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-11 w-11 sm:h-8 sm:w-8"
                        aria-label="Remove line item"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Discount</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={discountMajor}
                  onChange={(e) => setDiscountMajor(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Paid Now</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={paidMajor}
                  onChange={(e) => setPaidMajor(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Payment Method</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank">Bank Transfer</SelectItem>
                    <SelectItem value="credit">Credit</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="purchase-due-date">Payment due date (optional)</Label>
              <Input
                id="purchase-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Used for overdue tracking; leave empty if no date was agreed.
              </p>
            </div>
            {preview && (
              <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs flex justify-between">
                <span>
                  Total Bill:{" "}
                  <strong className="font-mono">
                    {formatNepaliNumber(preview.totalMinor, currency)}
                  </strong>
                </span>
                <span>
                  Payable Due:{" "}
                  <strong className="font-mono text-destructive">
                    {formatNepaliNumber(preview.dueMinor, currency)}
                  </strong>
                </span>
              </div>
            )}

            <Button
              type="submit"
              disabled={
                createMutation.isPending ||
                !queue.ready ||
                !!queue.pending ||
                !!queue.error ||
                queue.busy ||
                !canWrite
              }
              className="w-full"
            >
              {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Purchase Bill
            </Button>
          </form>
        </SheetContent>
      </Sheet>

      <Dialog
        open={
          Boolean(payPurchase) &&
          canPay &&
          paymentQueue.ready &&
          !paymentQueue.pending &&
          !paymentQueue.error
        }
        onOpenChange={(o) => !o && setPayPurchase(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Pay Supplier — {payPurchase?.bill_number}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              payMutation.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Amount Paid *</Label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={payAmt}
                onChange={(e) => setPayAmt(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Paid From</Label>
              <Select value={payAcc || accounts[0]?.id || ""} onValueChange={setPayAcc}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              type="submit"
              disabled={
                payMutation.isPending ||
                !canPay ||
                !paymentQueue.ready ||
                !!paymentQueue.pending ||
                !!paymentQueue.error
              }
              className="w-full"
            >
              Record Payment
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmReturn)}
        onOpenChange={(o) => !o && setConfirmReturn(null)}
        title="Process Purchase Return?"
        description={`This will deduct purchased quantities from stock and adjust supplier balance for ${confirmReturn?.bill_number}.`}
        confirmLabel="Process Return"
        onConfirm={() => confirmReturn && returnMutation.mutate(confirmReturn.id)}
      />
    </div>
  );
}
