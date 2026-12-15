import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBusinessAccount,
  listBusinessAccounts,
  toggleReconcileAccountTx,
  transferBusinessFunds,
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
import { ArrowLeftRight, Landmark, Plus, Wallet } from "lucide-react";

export const Route = createFileRoute("/_authenticated/business-accounts")({
  component: BusinessAccountsRoute,
});

function BusinessAccountsRoute() {
  const [addOpen, setAddOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  return (
    <BusinessPageShell
      title="Cash & Bank Accounts"
      subtitle="Monitor cash-in-hand, bank balances, inter-account transfers, and reconciliation."
      requiredPermission="accounts:read"
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setTransferOpen(true)}>
            <ArrowLeftRight className="mr-1.5 h-4 w-4" /> Transfer
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> Add Account
          </Button>
        </div>
      }
    >
      {({ businessId, currency, can }) => (
        <BusinessAccountsContent
          businessId={businessId}
          currency={currency}
          canWrite={can("accounts:write")}
          addOpen={addOpen}
          setAddOpen={setAddOpen}
          transferOpen={transferOpen}
          setTransferOpen={setTransferOpen}
        />
      )}
    </BusinessPageShell>
  );
}

function BusinessAccountsContent({
  businessId,
  currency,
  canWrite,
  addOpen,
  setAddOpen,
  transferOpen,
  setTransferOpen,
}: {
  businessId: string;
  currency: string;
  canWrite: boolean;
  addOpen: boolean;
  setAddOpen: (v: boolean) => void;
  transferOpen: boolean;
  setTransferOpen: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState<"cash" | "bank" | "wallet">("bank");
  const [bankName, setBankName] = useState("");
  const [openingBal, setOpeningBal] = useState("0");

  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [txAmount, setTxAmount] = useState("0");
  const [txNote, setTxNote] = useState("");

  const { data } = useQuery({
    queryKey: ["business_accounts", businessId],
    queryFn: () => listBusinessAccounts({ data: { business_id: businessId } }),
  });

  const accounts = data?.accounts ?? [];
  const transactions = data?.transactions ?? [];

  const createMutation = useMutation({
    mutationFn: () =>
      createBusinessAccount({
        data: {
          business_id: businessId,
          name: accName,
          account_type: accType,
          bank_name: bankName || null,
          opening_balance_minor: toMinor(Number(openingBal) || 0),
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] });
      toast.success("Account added.");
      setAddOpen(false);
      setAccName("");
      setBankName("");
      setOpeningBal("0");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  const transferMutation = useMutation({
    mutationFn: () =>
      transferBusinessFunds({
        data: {
          business_id: businessId,
          from_account_id: fromId,
          to_account_id: toId,
          amount_minor: toMinor(Number(txAmount) || 0),
          note: txNote || null,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] });
      toast.success("Funds transferred.");
      setTransferOpen(false);
      setTxAmount("0");
      setTxNote("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Transfer failed"),
  });

  const reconcileMutation = useMutation({
    mutationFn: ({ txId, reconciled }: { txId: string; reconciled: boolean }) =>
      toggleReconcileAccountTx({ data: { business_id: businessId, tx_id: txId, reconciled } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] }),
  });

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {accounts.map((a) => (
          <div key={a.id} className="card-elevated p-5 flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm">{a.name}</span>
                <Badge variant="outline" className="text-[10px] capitalize">{a.account_type}</Badge>
              </div>
              {a.bank_name && <p className="text-xs text-muted-foreground mt-0.5">{a.bank_name}</p>}
              <p className="mt-2 text-xl font-bold tabular text-primary">
                {formatNepaliNumber(a.current_balance_minor, currency)}
              </p>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-surface border border-border">
              {a.account_type === "cash" ? (
                <Wallet className="h-5 w-5 text-primary" />
              ) : (
                <Landmark className="h-5 w-5 text-info" />
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="card-elevated overflow-x-auto">
        <div className="p-4 border-b border-border font-bold text-sm">
          Account Cashflow & Reconciliation
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="p-3.5">Date</th>
              <th className="p-3.5">Account</th>
              <th className="p-3.5">Type</th>
              <th className="p-3.5">Note</th>
              <th className="p-3.5 text-right">Amount</th>
              <th className="p-3.5 text-center">Reconciled</th>
            </tr>
          </thead>
          <tbody>
            {transactions.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-xs text-muted-foreground">
                  No account transactions yet.
                </td>
              </tr>
            ) : (
              transactions.map((t: any) => (
                <tr key={t.id} className="border-b border-border/60">
                  <td className="p-3.5 text-xs text-muted-foreground">
                    {new Date(t.occurred_at).toLocaleDateString()}
                  </td>
                  <td className="p-3.5 font-medium">{t.business_accounts?.name || "—"}</td>
                  <td className="p-3.5">
                    <Badge variant="outline" className="text-[11px]">{t.tx_type}</Badge>
                  </td>
                  <td className="p-3.5 text-xs text-muted-foreground">{t.note || "—"}</td>
                  <td className="p-3.5 text-right font-mono font-semibold">
                    {formatNepaliNumber(t.amount_minor, currency)}
                  </td>
                  <td className="p-3.5 text-center">
                    <input
                      type="checkbox"
                      checked={Boolean(t.reconciled)}
                      disabled={!canWrite}
                      onChange={(e) =>
                        reconcileMutation.mutate({ txId: t.id, reconciled: e.target.checked })
                      }
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={addOpen && canWrite} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Add Cash / Bank Account</DialogTitle></DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Account Name *</Label>
              <Input required value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="e.g. Nabil Current A/C" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Type</Label>
                <Select value={accType} onValueChange={(v: "cash" | "bank" | "wallet") => setAccType(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank">Bank</SelectItem>
                    <SelectItem value="wallet">Digital Wallet</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Opening Balance</Label>
                <Input type="number" step="0.01" value={openingBal} onChange={(e) => setOpeningBal(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Bank / Provider Name</Label>
              <Input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Optional" />
            </div>
            <Button type="submit" className="w-full">Save Account</Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={transferOpen && canWrite} onOpenChange={setTransferOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Transfer Funds Between Accounts</DialogTitle></DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              transferMutation.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>From Account</Label>
              <Select value={fromId} onValueChange={setFromId}>
                <SelectTrigger><SelectValue placeholder="Select source" /></SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>To Account</Label>
              <Select value={toId} onValueChange={setToId}>
                <SelectTrigger><SelectValue placeholder="Select destination" /></SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Amount *</Label>
              <Input type="number" step="0.01" min="0.01" required value={txAmount} onChange={(e) => setTxAmount(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Note</Label>
              <Input value={txNote} onChange={(e) => setTxNote(e.target.value)} placeholder="Cash deposit to bank" />
            </div>
            <Button type="submit" className="w-full">Complete Transfer</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
