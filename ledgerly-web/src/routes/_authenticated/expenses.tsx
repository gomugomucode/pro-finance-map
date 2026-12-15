import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBusinessExpense,
  listBusinessAccounts,
  listBusinessExpenses,
} from "@/lib/finance.functions";
import { formatNepaliNumber } from "@/lib/business-accounting";
import { toMinor } from "@/lib/money";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, Plus } from "lucide-react";

export const Route = createFileRoute("/_authenticated/expenses")({
  component: ExpensesRoute,
});

function ExpensesRoute() {
  const [open, setOpen] = useState(false);

  return (
    <BusinessPageShell
      title="Business Expenses"
      subtitle="Track rent, payroll, utilities, and operational expenses with category & date filters."
      requiredPermission="expenses:read"
      actions={
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Add Expense
        </Button>
      }
    >
      {({ businessId, currency, can }) => (
        <ExpensesContent
          businessId={businessId}
          currency={currency}
          canWrite={can("expenses:write")}
          open={open}
          setOpen={setOpen}
        />
      )}
    </BusinessPageShell>
  );
}

function ExpensesContent({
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

  const expQuery = useQuery({
    queryKey: ["business_expenses", businessId],
    queryFn: () => listBusinessExpenses({ data: { business_id: businessId } }),
  });
  const accQuery = useQuery({
    queryKey: ["business_accounts", businessId],
    queryFn: () => listBusinessAccounts({ data: { business_id: businessId } }),
  });

  const expenses = expQuery.data?.expenses ?? [];
  const categories = expQuery.data?.categories ?? [];
  const accounts = accQuery.data?.accounts ?? [];

  const filtered = expenses.filter((e) => {
    const matchCat = catFilter === "all" || e.category_id === catFilter;
    const d = e.occurred_at.slice(0, 10);
    const matchFrom = !fromDate || d >= fromDate;
    const matchTo = !toDate || d <= toDate;
    return matchCat && matchFrom && matchTo;
  });

  const totalMinor = filtered.reduce((s, e) => s + e.amount_minor, 0);

  const createMutation = useMutation({
    mutationFn: () =>
      createBusinessExpense({
        data: {
          business_id: businessId,
          category_id: categoryId === "none" ? null : categoryId,
          account_id: accountId || accounts[0]?.id || null,
          title,
          amount_minor: toMinor(Number(amount) || 0),
          payment_method: paymentMethod,
          vendor_name: vendorName || null,
          notes: notes || null,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_expenses", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_dashboard", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] });
      toast.success("Expense recorded.");
      setOpen(false);
      setTitle("");
      setAmount("0");
      setVendorName("");
      setNotes("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save expense"),
  });

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-4 items-end">
        <div className="card-elevated p-4">
          <div className="text-xs text-muted-foreground">Filtered Total Expenses</div>
          <div className="mt-1 text-xl font-bold tabular text-destructive">
            {formatNepaliNumber(totalMinor, currency)}
          </div>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Category</Label>
          <Select value={catFilter} onValueChange={setCatFilter}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {categories.map((c: any) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">From Date</Label>
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">To Date</Label>
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </div>
      </div>

      <div className="card-elevated overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="p-3.5">Date</th>
              <th className="p-3.5">Title</th>
              <th className="p-3.5">Category</th>
              <th className="p-3.5">Vendor</th>
              <th className="p-3.5">Method</th>
              <th className="p-3.5 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-xs text-muted-foreground">
                  No expenses match your filter.
                </td>
              </tr>
            ) : (
              filtered.map((e) => (
                <tr key={e.id} className="border-b border-border/60 hover:bg-muted/30">
                  <td className="p-3.5 text-xs text-muted-foreground">
                    {new Date(e.occurred_at).toLocaleDateString()}
                  </td>
                  <td className="p-3.5 font-semibold">{e.title}</td>
                  <td className="p-3.5">
                    <Badge variant="outline" className="text-[11px]">
                      {e.expense_categories?.name || "General"}
                    </Badge>
                  </td>
                  <td className="p-3.5 text-xs text-muted-foreground">{e.vendor_name || "—"}</td>
                  <td className="p-3.5 text-xs capitalize">{e.payment_method}</td>
                  <td className="p-3.5 text-right font-mono font-bold text-destructive">
                    {formatNepaliNumber(e.amount_minor, currency)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={open && canWrite} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record Business Expense</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Expense Title *</Label>
              <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Shop Rent" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Category</Label>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">General</SelectItem>
                    {categories.map((c: any) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Amount *</Label>
                <Input type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Paid From</Label>
                <Select value={accountId || accounts[0]?.id || ""} onValueChange={setAccountId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {accounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Method</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank">Bank Transfer</SelectItem>
                    <SelectItem value="wallet">Wallet / QR</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Vendor / Payee</Label>
              <Input value={vendorName} onChange={(e) => setVendorName(e.target.value)} placeholder="Optional" />
            </div>
            <div className="space-y-1">
              <Label>Notes</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <Button type="submit" disabled={createMutation.isPending} className="w-full">
              {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Expense
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
