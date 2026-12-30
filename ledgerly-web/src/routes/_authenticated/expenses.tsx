import { BusinessDataState } from "@/components/BusinessDataState";
import { useProfile } from "@/hooks/useProfile";
import { useBusinessWrite } from "@/hooks/useBusinessWrite";
import { PendingBusinessWrite } from "@/components/PendingBusinessWrite";
import { createFileRoute } from "@tanstack/react-router";
import { validateCreateSearch } from "@/lib/business-workflows";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  createBusinessDocument,
  createExpenseCategory,
  listBusinessAccounts,
  listBusinessDocuments,
  listBusinessExpenses,
} from "@/lib/finance.functions";
import { formatNepaliNumber } from "@/lib/business-accounting";
import { toMinor } from "@/lib/money";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { DataColumn, DataTable, KpiCard, StatusBadge } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Eye, Loader2, Plus, Wallet } from "lucide-react";

export const Route = createFileRoute("/_authenticated/expenses")({
  validateSearch: validateCreateSearch,
  component: ExpensesRoute,
});

function ExpensesRoute() {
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
      title="Business Expenses"
      subtitle="Track operating expenses by category, filter by date, and attach receipt documents."
      requiredPermission="expenses:read"
      actionPermission="expenses:write"
      actions={
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Add Expense
        </Button>
      }
    >
      {({ businessId, currency, can }) =>
        profile?.id ? (
          <ExpensesContent
            key={profile.id + businessId}
            userId={profile.id}
            businessId={businessId}
            currency={currency}
            canWrite={can("expenses:write")}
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

function ExpensesContent({
  userId,
  businessId,
  currency,
  canWrite,
  open,
  setOpen,
}: {
  userId: string;
  businessId: string;
  currency: string;
  canWrite: boolean;
  open: boolean;
  setOpen: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const queue = useBusinessWrite(userId, businessId, "expense");
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("none");
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [vendorName, setVendorName] = useState("");
  const [notes, setNotes] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [newCatName, setNewCatName] = useState("");

  const expQuery = useQuery({
    queryKey: ["business_expenses", businessId],
    queryFn: () => listBusinessExpenses({ data: { business_id: businessId } }),
  });
  const accQuery = useQuery({
    queryKey: ["business_accounts", businessId],
    queryFn: () => listBusinessAccounts({ data: { business_id: businessId } }),
  });
  const docsQuery = useQuery({
    queryKey: ["business_documents", businessId],
    queryFn: () => listBusinessDocuments({ data: { business_id: businessId } }),
  });

  const expenses = expQuery.data?.expenses ?? [];
  const categories = expQuery.data?.categories ?? [];
  const accounts = accQuery.data?.accounts ?? [];
  const expenseDocs = (docsQuery.data ?? []).filter(
    (d: any) => d.entity_type === "expense" && d.entity_id,
  );

  const filtered = expenses.filter((e) => {
    const matchCat = catFilter === "all" || e.category_id === catFilter;
    const d = e.occurred_at.slice(0, 10);
    const matchFrom = !fromDate || d >= fromDate;
    const matchTo = !toDate || d <= toDate;
    const matchSearch =
      !search ||
      e.title.toLowerCase().includes(search.toLowerCase()) ||
      (e.vendor_name ?? "").toLowerCase().includes(search.toLowerCase());
    return matchCat && matchFrom && matchTo && matchSearch;
  });

  const totalMinor = filtered.reduce((s, e) => s + e.amount_minor, 0);

  const createMutation = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      if (receiptFile && !navigator.onLine)
        throw new Error("Remove the receipt before saving offline; attach it after syncing.");
      const expense = await queue.submit({
        business_id: businessId,
        category_id: categoryId === "none" ? null : categoryId,
        account_id: accountId || accounts[0]?.id || null,
        title,
        amount_minor: toMinor(Number(amount) || 0),
        payment_method: paymentMethod,
        vendor_name: vendorName || null,
        notes: notes || null,
      });
      if (expense && receiptFile) {
        try {
          const path = `business/${businessId}/${Date.now()}_${receiptFile.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
          const { error: upErr } = await supabase.storage
            .from("receipts")
            .upload(path, receiptFile);
          if (!upErr) {
            await createBusinessDocument({
              data: {
                business_id: businessId,
                entity_type: "expense",
                entity_id: expense.id,
                file_name: receiptFile.name,
                storage_path: path,
                mime_type: receiptFile.type || "application/octet-stream",
                size_bytes: receiptFile.size,
              },
            });
          } else {
            toast.warning("Expense posted, but receipt upload failed. Attach it separately.");
          }
        } catch {
          toast.warning("Expense posted, but receipt attachment failed.");
        }
      }
      return expense;
    },
    onSuccess: async (result) => {
      if (result)
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["business_expenses", businessId] }),
          queryClient.invalidateQueries({ queryKey: ["business_dashboard", businessId] }),
          queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] }),
          queryClient.invalidateQueries({ queryKey: ["business_documents", businessId] }),
        ]);
      if (result) toast.success("Expense recorded.");
      else toast.info("Pending expense saved in this tab. Sync after reconnecting.");
      setOpen(false);
      setTitle("");
      setAmount("0");
      setVendorName("");
      setNotes("");
      setReceiptFile(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save expense"),
  });

  const catMutation = useMutation({
    mutationFn: () =>
      createExpenseCategory({ data: { business_id: businessId, name: newCatName } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_expenses", businessId] });
      toast.success("Expense category added.");
      setNewCatName("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  const previewReceipt = async (expenseId: string) => {
    const doc = expenseDocs.find((d: any) => d.entity_id === expenseId);
    if (!doc) return;
    const { data, error } = await supabase.storage
      .from("receipts")
      .createSignedUrl(doc.storage_path, 120);
    if (error || !data?.signedUrl) {
      toast.error(error?.message || "Unable to open receipt");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const columns: DataColumn<any>[] = [
    {
      key: "date",
      header: "Date",
      sortValue: (e) => e.occurred_at,
      render: (e) => (
        <span className="text-xs text-muted-foreground">
          {new Date(e.occurred_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "title",
      header: "Expense",
      sortValue: (e) => e.title,
      render: (e) => (
        <div>
          <div className="font-medium">{e.title}</div>
          {e.vendor_name && (
            <div className="text-[11px] text-muted-foreground">{e.vendor_name}</div>
          )}
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      sortValue: (e) => e.expense_categories?.name || "General",
      render: (e) => <StatusBadge status="draft" label={e.expense_categories?.name || "General"} />,
    },
    {
      key: "method",
      header: "Method",
      render: (e) => (
        <span className="text-xs capitalize text-muted-foreground">{e.payment_method}</span>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      sortValue: (e) => e.amount_minor,
      render: (e) => (
        <span className="font-mono font-semibold text-destructive">
          {formatNepaliNumber(e.amount_minor, currency)}
        </span>
      ),
    },
    {
      key: "receipt",
      header: "Receipt",
      align: "right",
      render: (e) =>
        expenseDocs.some((d: any) => d.entity_id === e.id) ? (
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            title="Preview Receipt"
            onClick={() => previewReceipt(e.id)}
          >
            <Eye className="h-3.5 w-3.5 text-primary" />
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
  ];

  if (expQuery.isError || expQuery.isPending)
    return (
      <BusinessDataState
        label="expenses"
        failed={expQuery.isError}
        retry={() => void expQuery.refetch()}
      />
    );

  return (
    <div className="space-y-6">
      <PendingBusinessWrite
        queue={queue}
        canWrite={canWrite}
        onSynced={async () => {
          await Promise.all(
            [
              "business_expenses",
              "business_dashboard",
              "business_accounts",
              "business_reports",
              "business_documents",
            ].map((key) => queryClient.invalidateQueries({ queryKey: [key, businessId] })),
          );
          toast.success("Expense synced.");
        }}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          label="Filtered Expenses"
          value={formatNepaliNumber(totalMinor, currency)}
          trendTone="negative"
          icon={<Wallet className="h-4 w-4" />}
        />
        <KpiCard label="Expense Entries" value={String(filtered.length)} />
        <KpiCard label="Categories" value={String(categories.length)} />
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        getRowKey={(e) => e.id}
        loading={expQuery.isLoading}
        searchPlaceholder="Search title or vendor..."
        searchValue={search}
        onSearchChange={setSearch}
        emptyIcon={<Wallet className="h-5 w-5" />}
        emptyTitle="No expenses recorded"
        emptyDescription="Log rent, utilities, salaries, or supplies with optional receipt attachments."
        emptyAction={
          canWrite ? (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Add Expense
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
        mobileCard={(e) => (
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">{e.title}</div>
                {e.vendor_name && (
                  <div className="text-xs text-muted-foreground truncate">{e.vendor_name}</div>
                )}
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  {new Date(e.occurred_at).toLocaleDateString()} ·{" "}
                  <span className="capitalize">{e.payment_method}</span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-mono text-sm font-semibold text-destructive">
                  {formatNepaliNumber(e.amount_minor, currency)}
                </div>
                <div className="mt-1">
                  <StatusBadge status="draft" label={e.expense_categories?.name || "General"} />
                </div>
              </div>
            </div>
            {expenseDocs.some((d: any) => d.entity_id === e.id) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => previewReceipt(e.id)}
              >
                <Eye className="mr-1.5 h-3.5 w-3.5 text-primary" /> Preview Receipt
              </Button>
            )}
          </div>
        )}
      />

      <Sheet open={open && canWrite && !queue.pending && !queue.error} onOpenChange={setOpen}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader className="border-b border-border pb-4">
            <SheetTitle>Record Business Expense</SheetTitle>
          </SheetHeader>
          <form
            className="space-y-4 py-4"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <div className="space-y-1.5">
              <Label>Expense Title *</Label>
              <Input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Shop Rent"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">General</SelectItem>
                    {categories.map((c: any) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Amount *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Paid From</Label>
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
              <div className="space-y-1.5">
                <Label>Method</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank">Bank Transfer</SelectItem>
                    <SelectItem value="wallet">Wallet / QR</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Vendor / Payee</Label>
              <Input
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="Optional"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Receipt Attachment (Image / PDF)</Label>
              <Input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
              />
            </div>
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
              Save Expense
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
}
