import { createFileRoute } from "@tanstack/react-router";
import { validateCreateSearch } from "@/lib/business-workflows";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  cancelSale,
  convertQuotation,
  createSale,
  listBusinessAccounts,
  listParties,
  listProducts,
  listSales,
  recordPartyPayment,
  returnSale,
} from "@/lib/finance.functions";
import { useBusiness } from "@/hooks/useBusiness";
import { computeInvoiceTotals, formatNepaliNumber } from "@/lib/business-accounting";
import { parsePosMoney, posPaymentAccountType, type PosPaymentMethod } from "@/lib/pos-checkout";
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
import { Ban, HandCoins, Loader2, Plus, Printer, Receipt, RotateCcw, Trash2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/sales")({
  validateSearch: validateCreateSearch,
  component: SalesRoute,
});

function SalesRoute() {
  const { create } = Route.useSearch();
  const navigate = Route.useNavigate();
  const createOpen = create === true;
  const setCreateOpen = (value: boolean) => {
    void navigate({ search: value ? { create: true } : {}, replace: true });
  };

  return (
    <BusinessPageShell
      title="Sales & Invoices"
      subtitle="Create GST/VAT invoices, track collections, print PDFs, and process returns."
      requiredPermission="sales:read"
      actionPermission="sales:write"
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
  const { business, settings } = useBusiness();
  const [search, setSearch] = useState("");
  const [quickCode, setQuickCode] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [printSale, setPrintSale] = useState<any | null>(null);
  const [collectSale, setCollectSale] = useState<any | null>(null);
  const [collectAmt, setCollectAmt] = useState("0");
  const [collectAcc, setCollectAcc] = useState("");
  const [conversion, setConversion] = useState<any | null>(null);
  const [conversionMethod, setConversionMethod] = useState<PosPaymentMethod>("credit");
  const [conversionAccount, setConversionAccount] = useState("");
  const [conversionPaid, setConversionPaid] = useState("0");
  const [confirmAction, setConfirmAction] = useState<{
    type: "return" | "cancel";
    sale: any;
  } | null>(null);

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
  const convertedQuotes = new Map(
    sales
      .filter((s: any) => s.sale_type === "invoice" && s.parent_sale_id)
      .map((s: any) => [s.parent_sale_id, s.invoice_number]),
  );
  const customers = (partiesQuery.data ?? []).filter(
    (p) => p.type === "customer" || p.type === "both",
  );
  const products = productsQuery.data?.products ?? [];
  const accounts = accountsQuery.data?.accounts ?? [];

  // Drawer form state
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
          paidMinor: toMinor(Number(paidMajor) || 0),
        },
      );
    } catch {
      return null;
    }
  }, [lines, discountMajor, paidMajor]);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["business_sales", businessId] }),
      queryClient.invalidateQueries({ queryKey: ["pos_catalog", businessId] }),
      queryClient.invalidateQueries({ queryKey: ["business_reports", businessId] }),
      queryClient.invalidateQueries({ queryKey: ["business_dashboard", businessId] }),
      queryClient.invalidateQueries({ queryKey: ["business_products", businessId] }),
      queryClient.invalidateQueries({ queryKey: ["business_parties", businessId] }),
      queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] }),
    ]);
  };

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
      await invalidateAll();
      toast.success("Sale recorded and inventory/ledger updated.");
      setCreateOpen(false);
      setLines([
        {
          product_id: "",
          item_name: "",
          quantity: 1,
          unit_price: "0",
          discount: "0",
          tax_pct: "13",
        },
      ]);
      setPaidMajor("0");
      setDiscountMajor("0");
      setNotes("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save sale"),
  });

  const returnMutation = useMutation({
    mutationFn: (saleId: string) =>
      returnSale({ data: { business_id: businessId, sale_id: saleId, note: "Customer return" } }),
    onSuccess: async () => {
      await invalidateAll();
      toast.success("Sales return processed.");
      setConfirmAction(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Return failed"),
  });

  const cancelMutation = useMutation({
    mutationFn: (saleId: string) =>
      cancelSale({
        data: { business_id: businessId, sale_id: saleId, reason: "Cancelled by staff" },
      }),
    onSuccess: async () => {
      await invalidateAll();
      toast.success("Invoice cancelled.");
      setConfirmAction(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Cancellation failed"),
  });

  function openConversion(s: any) {
    setConversion(s);
    setConversionMethod(s.party_id ? "credit" : "cash");
    setConversionPaid(s.party_id ? "0" : (s.total_minor / 100).toFixed(2));
    setConversionAccount("");
  }
  const conversionMutation = useMutation({
    mutationFn: () => {
      if (!conversion) throw new Error("Select a quotation.");
      const paid = conversionMethod === "credit" ? 0 : parsePosMoney(conversionPaid);
      if (
        paid > conversion.total_minor ||
        (!conversion.party_id && paid !== conversion.total_minor)
      )
        throw new Error(
          "Walk-in invoices must be paid in full, and payment cannot exceed the total.",
        );
      if (conversionMethod !== "credit" && (paid <= 0 || !conversionAccount))
        throw new Error("Choose a payment account and a positive amount.");
      return convertQuotation({
        data: {
          business_id: businessId,
          quotation_id: conversion.id,
          paid_minor: paid,
          payment_method: conversionMethod,
          account_id: conversionMethod === "credit" ? null : conversionAccount,
        },
      });
    },
    onSuccess: async () => {
      await invalidateAll();
      setConversion(null);
      toast.success("Quotation converted to invoice.");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Conversion failed"),
  });
  const saleStatus = (s: any) => (convertedQuotes.has(s.id) ? "converted" : s.status);
  const isOpenQuote = (s: any) =>
    s.sale_type === "quotation" && s.status === "draft" && !convertedQuotes.has(s.id);
  const statusLabel = (s: any) =>
    convertedQuotes.has(s.id) ? (
      <span className="text-xs font-medium text-success">
        Converted · {String(convertedQuotes.get(s.id))}
      </span>
    ) : (
      <StatusBadge status={s.status} />
    );

  const collectMutation = useMutation({
    mutationFn: () =>
      recordPartyPayment({
        data: {
          business_id: businessId,
          party_id: collectSale.party_id,
          direction: "in",
          sale_id: collectSale.id,
          amount_minor: toMinor(Number(collectAmt) || 0),
          account_id: collectAcc || accounts[0]?.id || null,
          payment_method: "cash",
          note: `Collection for ${collectSale.invoice_number}`,
        },
      }),
    onSuccess: async () => {
      await invalidateAll();
      toast.success("Payment collected.");
      setCollectSale(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Payment failed"),
  });

  const filtered = sales.filter((s: any) => {
    const matchStatus = statusFilter === "all" || saleStatus(s) === statusFilter;
    const matchCust = customerFilter === "all" || s.party_id === customerFilter;
    const d = s.issued_at.slice(0, 10);
    const matchFrom = !fromDate || d >= fromDate;
    const matchTo = !toDate || d <= toDate;
    const matchSearch =
      !search ||
      s.invoice_number.toLowerCase().includes(search.toLowerCase()) ||
      (s.parties?.name ?? "").toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchCust && matchFrom && matchTo && matchSearch;
  });

  const activeSales = filtered.filter(
    (s: any) => s.status !== "returned" && s.status !== "cancelled" && s.sale_type === "invoice",
  );
  const totalSalesMinor = activeSales.reduce(
    (acc: number, s: any) => acc + Number(s.total_minor),
    0,
  );
  const totalCollectedMinor = activeSales.reduce(
    (acc: number, s: any) => acc + Number(s.paid_minor),
    0,
  );
  const totalDueMinor = activeSales.reduce((acc: number, s: any) => acc + Number(s.due_minor), 0);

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

  const addByCode = () => {
    const code = quickCode.trim().toLowerCase();
    if (!code) return;
    const matches = products.filter((p) =>
      [p.sku, p.barcode].some((value) => value?.toLowerCase() === code),
    );
    if (matches.length !== 1) {
      toast.error(
        matches.length
          ? "Multiple matching products; select manually."
          : "No matching SKU or barcode.",
      );
      return;
    }
    const product = matches[0];
    const quantity = lines
      .filter((l) => l.product_id === product.id)
      .reduce((n, l) => n + l.quantity, 0);
    if (
      saleType === "invoice" &&
      product.track_inventory &&
      !settings?.allow_negative_stock &&
      quantity + 1 > Number(product.current_stock)
    ) {
      toast.error("Not enough stock for this product.");
      return;
    }
    const newLine: DraftLine = {
      product_id: product.id,
      item_name: product.name,
      quantity: 1,
      unit_price: (product.selling_price_minor / 100).toString(),
      discount: "0",
      tax_pct: (product.tax_rate_bps / 100).toString(),
    };
    setLines((previous) => {
      const blank = previous.findIndex((l) => !l.product_id && !l.item_name.trim());
      return blank === -1
        ? [...previous, newLine]
        : previous.map((l, i) => (i === blank ? newLine : l));
    });
    setQuickCode("");
  };

  const columns: DataColumn<any>[] = [
    {
      key: "invoice_number",
      header: "Invoice #",
      sortValue: (s) => s.invoice_number,
      render: (s) => (
        <span className="font-mono font-semibold text-foreground">{s.invoice_number}</span>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      sortValue: (s) => s.parties?.name || "Walk-in",
      render: (s) =>
        s.parties?.name || <span className="text-muted-foreground">Walk-in Customer</span>,
    },
    {
      key: "date",
      header: "Date",
      sortValue: (s) => s.issued_at,
      render: (s) => (
        <span className="text-xs text-muted-foreground">
          {new Date(s.issued_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      sortValue: (s) => Number(s.total_minor),
      render: (s) => (
        <span className="font-mono font-semibold">
          {formatNepaliNumber(s.total_minor, currency)}
        </span>
      ),
    },
    {
      key: "paid",
      header: "Paid",
      align: "right",
      sortValue: (s) => Number(s.paid_minor),
      render: (s) => (
        <span className="font-mono text-success">{formatNepaliNumber(s.paid_minor, currency)}</span>
      ),
    },
    {
      key: "due",
      header: "Due",
      align: "right",
      sortValue: (s) => Number(s.due_minor),
      render: (s) => (
        <span
          className={`font-mono ${s.due_minor > 0 ? "text-destructive font-medium" : "text-muted-foreground"}`}
        >
          {formatNepaliNumber(s.due_minor, currency)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (s) => s.status,
      render: statusLabel,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (s) => (
        <div className="inline-flex items-center gap-1">
          {canWrite && isOpenQuote(s) && (
            <Button size="sm" variant="outline" onClick={() => openConversion(s)}>
              Convert
            </Button>
          )}
          {canWrite &&
            s.sale_type === "invoice" &&
            s.party_id &&
            s.due_minor > 0 &&
            s.status !== "cancelled" &&
            s.status !== "returned" && (
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                title="Collect Payment"
                onClick={() => {
                  setCollectSale(s);
                  setCollectAmt((s.due_minor / 100).toString());
                }}
              >
                <HandCoins className="h-3.5 w-3.5 text-success" />
              </Button>
            )}
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            title="Print / PDF"
            onClick={() => setPrintSale(s)}
          >
            <Printer className="h-3.5 w-3.5" />
          </Button>
          {canReturn && s.status !== "returned" && s.status !== "cancelled" && (
            <>
              {s.sale_type === "invoice" && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  title="Sales Return"
                  onClick={() => setConfirmAction({ type: "return", sale: s })}
                >
                  <RotateCcw className="h-3.5 w-3.5 text-warning" />
                </Button>
              )}
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                title="Cancel Invoice"
                onClick={() => setConfirmAction({ type: "cancel", sale: s })}
              >
                <Ban className="h-3.5 w-3.5 text-destructive" />
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 no-print">
        <KpiCard
          label="Total Sales"
          value={formatNepaliNumber(totalSalesMinor, currency)}
          icon={<Receipt className="h-4 w-4" />}
        />
        <KpiCard
          label="Collected"
          value={formatNepaliNumber(totalCollectedMinor, currency)}
          trendTone="positive"
        />
        <KpiCard
          label="Outstanding Due"
          value={formatNepaliNumber(totalDueMinor, currency)}
          trendTone="negative"
        />
        <KpiCard label="Filtered Invoices" value={String(filtered.length)} />
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        getRowKey={(s) => s.id}
        loading={salesQuery.isLoading}
        searchPlaceholder="Search invoice # or customer..."
        searchValue={search}
        onSearchChange={setSearch}
        emptyIcon={<Receipt className="h-5 w-5" />}
        emptyTitle="No sales invoices found"
        emptyDescription="Create an invoice to automatically update stock levels, customer ledgers, and cash balances."
        emptyAction={
          canWrite ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Create First Invoice
            </Button>
          ) : undefined
        }
        toolbar={
          <>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-11 sm:h-9 w-[calc(50%-0.25rem)] sm:w-36 text-xs bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="partial">Partial</SelectItem>
                <SelectItem value="unpaid">Unpaid</SelectItem>
                <SelectItem value="returned">Returned</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
                <SelectItem value="draft">Open quotation</SelectItem>
                <SelectItem value="converted">Converted quotation</SelectItem>
              </SelectContent>
            </Select>
            <Select value={customerFilter} onValueChange={setCustomerFilter}>
              <SelectTrigger className="h-11 sm:h-9 w-[calc(50%-0.25rem)] sm:w-40 text-xs bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Customers</SelectItem>
                {customers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-11 sm:h-9 w-[calc(50%-0.25rem)] sm:w-36 text-xs bg-card"
            />
            <Input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-11 sm:h-9 w-[calc(50%-0.25rem)] sm:w-36 text-xs bg-card"
            />
          </>
        }
        mobileCard={(s) => (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono text-xs font-semibold">{s.invoice_number}</div>
                <div className="text-sm font-medium truncate">
                  {s.parties?.name || "Walk-in Customer"}
                </div>
                <div className="text-xs text-muted-foreground">
                  {new Date(s.issued_at).toLocaleDateString()}
                </div>
              </div>
              {statusLabel(s)}
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2.5 text-xs">
              <div>
                <div className="text-[11px] text-muted-foreground">Total</div>
                <div className="font-mono font-semibold">
                  {formatNepaliNumber(s.total_minor, currency)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">Paid</div>
                <div className="font-mono text-success">
                  {formatNepaliNumber(s.paid_minor, currency)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">Due</div>
                <div
                  className={`font-mono ${s.due_minor > 0 ? "text-destructive font-medium" : "text-muted-foreground"}`}
                >
                  {formatNepaliNumber(s.due_minor, currency)}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {canWrite && isOpenQuote(s) && (
                <Button size="sm" variant="outline" onClick={() => openConversion(s)}>
                  Convert to invoice
                </Button>
              )}
              {canWrite &&
                s.sale_type === "invoice" &&
                s.party_id &&
                s.due_minor > 0 &&
                s.status !== "cancelled" &&
                s.status !== "returned" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCollectSale(s);
                      setCollectAmt((s.due_minor / 100).toString());
                    }}
                  >
                    <HandCoins className="mr-1.5 h-3.5 w-3.5 text-success" /> Collect
                  </Button>
                )}
              <Button size="sm" variant="outline" onClick={() => setPrintSale(s)}>
                <Printer className="mr-1.5 h-3.5 w-3.5" /> Print / PDF
              </Button>
              {canReturn && s.status !== "returned" && s.status !== "cancelled" && (
                <>
                  {s.sale_type === "invoice" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmAction({ type: "return", sale: s })}
                    >
                      <RotateCcw className="mr-1 h-3.5 w-3.5 text-warning" /> Return
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => setConfirmAction({ type: "cancel", sale: s })}
                  >
                    <Ban className="mr-1 h-3.5 w-3.5" /> Cancel
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      />

      {/* Slide-Over Invoice Creation Drawer */}
      <Sheet open={createOpen && canWrite} onOpenChange={setCreateOpen}>
        <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
          <SheetHeader className="border-b border-border pb-4">
            <SheetTitle>Create Sales Invoice / Quotation</SheetTitle>
          </SheetHeader>

          <form
            className="space-y-5 py-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!preview || createMutation.isPending) return;
              if (saleType === "invoice" && partyId === "walkin" && preview.dueMinor > 0) {
                toast.error("Select a customer for credit sales or collect the full amount.");
                return;
              }
              if (saleType === "quotation" && preview.paidMinor > 0) {
                toast.error("Quotations cannot record payments.");
                return;
              }
              createMutation.mutate();
            }}
          >
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Customer</Label>
                <Select value={partyId} onValueChange={setPartyId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="walkin">Walk-in Customer</SelectItem>
                    {customers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Document Type</Label>
                <Select
                  value={saleType}
                  onValueChange={(v: "invoice" | "quotation") => setSaleType(v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="invoice">Tax Invoice</SelectItem>
                    <SelectItem value="quotation">Quotation (Draft)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Deposit Account</Label>
                <Select value={accountId || accounts[0]?.id || ""} onValueChange={setAccountId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Account" />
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

            <div className="space-y-2.5">
              <div className="rounded-lg border border-border p-3 space-y-2">
                <Label htmlFor="quick-code">Quick billing · SKU or barcode</Label>
                <div className="flex gap-2">
                  <Input
                    id="quick-code"
                    value={quickCode}
                    onChange={(e) => setQuickCode(e.target.value)}
                    placeholder="Scan or enter code"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addByCode();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={addByCode}
                    disabled={!quickCode.trim() || productsQuery.isLoading}
                  >
                    Add item
                  </Button>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <Label>Line Items</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      {
                        product_id: "",
                        item_name: "",
                        quantity: 1,
                        unit_price: "0",
                        discount: "0",
                        tax_pct: "13",
                      },
                    ])
                  }
                >
                  + Add Line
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
                      onValueChange={(val) => handleSelectProduct(idx, val)}
                    >
                      <SelectTrigger className="h-11 sm:h-8 text-xs">
                        <SelectValue placeholder="Select inventory product" />
                      </SelectTrigger>
                      <SelectContent>
                        {products.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name} ({p.current_stock} {p.unit})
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
                      step="0.001"
                      min="0.001"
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
                    <span className="text-[11px] text-muted-foreground">Rate</span>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.unit_price}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, unit_price: e.target.value } : x,
                          ),
                        )
                      }
                      className="h-11 sm:h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-6 sm:col-span-2 space-y-1">
                    <span className="text-[11px] text-muted-foreground">Tax %</span>
                    <Input
                      type="number"
                      step="0.1"
                      min="0"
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
                <Label>Extra Discount</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={discountMajor}
                  onChange={(e) => setDiscountMajor(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Paid Amount Now</Label>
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
                    <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                    <SelectItem value="qr_wallet">QR / Wallet</SelectItem>
                    <SelectItem value="credit">Credit</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {preview && (
              <div className="rounded-xl border border-border bg-muted/30 p-4 text-xs grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  Subtotal:{" "}
                  <div className="font-mono font-semibold text-sm mt-0.5">
                    {formatNepaliNumber(preview.subtotalMinor, currency)}
                  </div>
                </div>
                <div>
                  Tax:{" "}
                  <div className="font-mono font-semibold text-sm mt-0.5">
                    {formatNepaliNumber(preview.taxMinor, currency)}
                  </div>
                </div>
                <div>
                  Grand Total:{" "}
                  <div className="font-mono font-semibold text-sm text-primary mt-0.5">
                    {formatNepaliNumber(preview.totalMinor, currency)}
                  </div>
                </div>
                <div>
                  Balance Due:{" "}
                  <div className="font-mono font-semibold text-sm text-destructive mt-0.5">
                    {formatNepaliNumber(preview.dueMinor, currency)}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional invoice remarks"
              />
            </div>

            <Button
              type="submit"
              disabled={createMutation.isPending || !preview}
              className="w-full"
            >
              {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save {saleType === "quotation" ? "Quotation" : "Sales Invoice"}
            </Button>
          </form>
        </SheetContent>
      </Sheet>

      {/* Collect Payment Dialog */}
      <Dialog open={Boolean(collectSale)} onOpenChange={(o) => !o && setCollectSale(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Collect Payment — {collectSale?.invoice_number}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              collectMutation.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Amount Received *</Label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={collectAmt}
                onChange={(e) => setCollectAmt(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Deposit To</Label>
              <Select value={collectAcc || accounts[0]?.id || ""} onValueChange={setCollectAcc}>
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
            <Button type="submit" disabled={collectMutation.isPending} className="w-full">
              Record Payment
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Print / PDF Preview */}
      <Dialog open={Boolean(printSale)} onOpenChange={(o) => !o && setPrintSale(null)}>
        <DialogContent className="sm:max-w-2xl">
          {printSale && (
            <div className="space-y-5">
              <div className="flex items-start justify-between border-b border-border pb-4">
                <div className="space-y-1">
                  {business?.logo_url && (
                    <img
                      src={business.logo_url}
                      alt={business.name}
                      className="h-10 w-auto object-contain mb-1"
                    />
                  )}
                  <div className="text-sm font-bold">{business?.name}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {[
                      business?.address,
                      business?.phone,
                      business?.tax_id ? `PAN/VAT: ${business.tax_id}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  <h2 className="text-lg font-bold pt-2">{printSale.invoice_number}</h2>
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
                      <td className="py-2 text-right font-mono">
                        {formatNepaliNumber(it.unit_price_minor, currency)}
                      </td>
                      <td className="py-2 text-right font-mono">
                        {formatNepaliNumber(it.tax_minor, currency)}
                      </td>
                      <td className="py-2 text-right font-mono font-semibold">
                        {formatNepaliNumber(it.line_total_minor, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="ml-auto max-w-xs space-y-1 text-xs">
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span className="font-mono">
                    {formatNepaliNumber(printSale.subtotal_minor, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Discount:</span>
                  <span className="font-mono">
                    -{formatNepaliNumber(printSale.discount_minor, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Tax:</span>
                  <span className="font-mono">
                    {formatNepaliNumber(printSale.tax_minor, currency)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-border pt-1.5 font-bold text-sm">
                  <span>Grand Total:</span>
                  <span className="font-mono">
                    {formatNepaliNumber(printSale.total_minor, currency)}
                  </span>
                </div>
                <div className="flex justify-between text-success">
                  <span>Paid:</span>
                  <span className="font-mono">
                    {formatNepaliNumber(printSale.paid_minor, currency)}
                  </span>
                </div>
                <div className="flex justify-between text-destructive">
                  <span>Balance Due:</span>
                  <span className="font-mono">
                    {formatNepaliNumber(printSale.due_minor, currency)}
                  </span>
                </div>
              </div>
              {settings?.invoice_footer_note && (
                <p className="border-t border-border pt-3 text-center text-xs text-muted-foreground">
                  {settings.invoice_footer_note}
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(conversion)}
        onOpenChange={(open) => !open && !conversionMutation.isPending && setConversion(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Convert quotation to invoice</DialogTitle>
          </DialogHeader>
          {conversion && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!conversionMutation.isPending) conversionMutation.mutate();
              }}
            >
              <p className="text-sm text-muted-foreground">
                Original {conversion.invoice_number} ·{" "}
                {formatNepaliNumber(conversion.total_minor, currency)}. This posts stock and ledger
                movements and closes the quotation.
              </p>
              <div className="space-y-1">
                <Label>Payment method</Label>
                <Select
                  value={conversionMethod}
                  onValueChange={(v: PosPaymentMethod) => {
                    setConversionMethod(v);
                    setConversionAccount("");
                    setConversionPaid(
                      v === "credit" ? "0" : (conversion.total_minor / 100).toFixed(2),
                    );
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {conversion.party_id && <SelectItem value="credit">Unpaid / credit</SelectItem>}
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank_transfer">Bank transfer</SelectItem>
                    <SelectItem value="qr_wallet">QR wallet</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {conversionMethod !== "credit" && (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="conversion-paid">Amount paid</Label>
                    <Input
                      id="conversion-paid"
                      inputMode="decimal"
                      value={conversionPaid}
                      onChange={(e) => setConversionPaid(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Payment account</Label>
                    <Select value={conversionAccount} onValueChange={setConversionAccount}>
                      <SelectTrigger>
                        <SelectValue placeholder="Choose account" />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts
                          .filter(
                            (a) =>
                              !a.is_archived &&
                              a.account_type === posPaymentAccountType(conversionMethod),
                          )
                          .map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}
              <Button type="submit" disabled={conversionMutation.isPending} className="w-full">
                {conversionMutation.isPending ? "Converting…" : "Create invoice"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onOpenChange={(o) => !o && setConfirmAction(null)}
        title={confirmAction?.type === "return" ? "Process Sales Return?" : "Cancel Sales Invoice?"}
        description={`This will reverse stock quantities, customer ledger balance, and cash refunds for ${confirmAction?.sale?.invoice_number}.`}
        confirmLabel={confirmAction?.type === "return" ? "Process Return" : "Cancel Invoice"}
        onConfirm={() => {
          if (!confirmAction) return;
          if (confirmAction.type === "return") returnMutation.mutate(confirmAction.sale.id);
          else cancelMutation.mutate(confirmAction.sale.id);
        }}
      />
    </div>
  );
}
