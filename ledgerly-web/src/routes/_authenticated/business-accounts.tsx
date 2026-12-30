import { invalidateBusinessRecords } from "@/lib/business-query-cache";
import { BusinessDataState } from "@/components/BusinessDataState";
import { useProfile } from "@/hooks/useProfile";
import { useBusinessWrite } from "@/hooks/useBusinessWrite";
import { PendingBusinessWrite } from "@/components/PendingBusinessWrite";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBusinessAccount,
  listBusinessAccounts,
  toggleReconcileAccountTx,
} from "@/lib/finance.functions";
import { formatNepaliNumber } from "@/lib/business-accounting";
import { toMinor } from "@/lib/money";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { DataColumn, DataTable, KpiCard, StatusBadge } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { ArrowLeftRight, Landmark, Plus, Wallet } from "lucide-react";

export const Route = createFileRoute("/_authenticated/business-accounts")({
  component: BusinessAccountsRoute,
});

function BusinessAccountsRoute() {
  const { profile } = useProfile();
  const [addOpen, setAddOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  return (
    <BusinessPageShell
      title="Business Accounts"
      subtitle="Monitor cash-in-hand, bank accounts, wallets, transfers, and transaction reconciliation."
      requiredPermission="accounts:read"
      actionPermission="accounts:write"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setManualOpen(true)}>
            Inflow / Outflow
          </Button>
          <Button size="sm" variant="outline" onClick={() => setTransferOpen(true)}>
            <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" /> Transfer
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> Add Account
          </Button>
        </div>
      }
    >
      {({ businessId, currency, can }) =>
        profile?.id ? (
          <BusinessAccountsContent
            userId={profile.id}
            key={profile.id + businessId}
            businessId={businessId}
            currency={currency}
            canWrite={can("accounts:write")}
            addOpen={addOpen}
            setAddOpen={setAddOpen}
            transferOpen={transferOpen}
            setTransferOpen={setTransferOpen}
            manualOpen={manualOpen}
            setManualOpen={setManualOpen}
          />
        ) : (
          <p role="status">Checking signed-in user…</p>
        )
      }
    </BusinessPageShell>
  );
}

function BusinessAccountsContent({
  userId,
  businessId,
  currency,
  canWrite,
  addOpen,
  setAddOpen,
  transferOpen,
  setTransferOpen,
  manualOpen,
  setManualOpen,
}: {
  userId: string;
  businessId: string;
  currency: string;
  canWrite: boolean;
  addOpen: boolean;
  setAddOpen: (v: boolean) => void;
  transferOpen: boolean;
  setTransferOpen: (v: boolean) => void;
  manualOpen: boolean;
  setManualOpen: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const transferQueue = useBusinessWrite(userId, businessId, "transfer");
  const cashQueue = useBusinessWrite(userId, businessId, "cash");
  const invalidatePosted = async () => {
    await invalidateBusinessRecords(queryClient, businessId);
  };
  const [search, setSearch] = useState("");
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState<"cash" | "bank" | "wallet">("bank");
  const [bankName, setBankName] = useState("");
  const [openingBal, setOpeningBal] = useState("0");

  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [txAmount, setTxAmount] = useState("0");
  const [txNote, setTxNote] = useState("");

  const [manAccId, setManAccId] = useState("");
  const [manType, setManType] = useState<"inflow" | "outflow">("inflow");
  const [manAmount, setManAmount] = useState("0");
  const [manNote, setManNote] = useState("");

  const { data, isLoading, isPending, isError, refetch } = useQuery({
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
      await invalidateBusinessRecords(queryClient, businessId);
      toast.success("Account created.");
      setAddOpen(false);
      setAccName("");
      setBankName("");
      setOpeningBal("0");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  const transferMutation = useMutation({
    networkMode: "always",
    mutationFn: () =>
      transferQueue.submit({
        business_id: businessId,
        from_account_id: fromId,
        to_account_id: toId,
        amount_minor: toMinor(Number(txAmount) || 0),
        note: txNote || null,
      }),
    onSuccess: async (result) => {
      if (!result) {
        toast.info("Saved in this tab; sync after reconnecting.");
        setTransferOpen(false);
        return;
      }
      await invalidatePosted();
      await queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] });
      toast.success("Funds transferred.");
      setTransferOpen(false);
      setTxAmount("0");
      setTxNote("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Transfer failed"),
  });

  const manualMutation = useMutation({
    networkMode: "always",
    mutationFn: () =>
      cashQueue.submit({
        business_id: businessId,
        account_id: manAccId || accounts[0]?.id,
        tx_type: manType,
        amount_minor: toMinor(Number(manAmount) || 0),
        note: manNote || null,
      }),
    onSuccess: async (result) => {
      if (!result) {
        toast.info("Saved in this tab; sync after reconnecting.");
        setManualOpen(false);
        return;
      }
      await invalidatePosted();
      await queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_dashboard", businessId] });
      toast.success("Cashflow entry recorded.");
      setManualOpen(false);
      setManAmount("0");
      setManNote("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });

  const reconcileMutation = useMutation({
    mutationFn: ({ txId, reconciled }: { txId: string; reconciled: boolean }) =>
      toggleReconcileAccountTx({ data: { business_id: businessId, tx_id: txId, reconciled } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] }),
  });

  const filteredTx = transactions.filter(
    (t: any) =>
      !search ||
      (t.business_accounts?.name ?? "").toLowerCase().includes(search.toLowerCase()) ||
      (t.note ?? "").toLowerCase().includes(search.toLowerCase()),
  );

  const columns: DataColumn<any>[] = [
    {
      key: "date",
      header: "Date",
      sortValue: (t) => t.occurred_at,
      render: (t) => (
        <span className="text-xs text-muted-foreground">
          {new Date(t.occurred_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "account",
      header: "Account",
      sortValue: (t) => t.business_accounts?.name || "",
      render: (t) => <span className="font-medium">{t.business_accounts?.name || "—"}</span>,
    },
    {
      key: "type",
      header: "Type",
      sortValue: (t) => t.tx_type,
      render: (t) => (
        <StatusBadge
          status={t.tx_type.includes("in") || t.tx_type === "opening" ? "paid" : "unpaid"}
          label={t.tx_type.replace(/_/g, " ")}
        />
      ),
    },
    {
      key: "note",
      header: "Note",
      render: (t) => <span className="text-xs text-muted-foreground">{t.note || "—"}</span>,
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      sortValue: (t) => t.amount_minor,
      render: (t) => (
        <span className="font-mono font-semibold">
          {formatNepaliNumber(t.amount_minor, currency)}
        </span>
      ),
    },
    {
      key: "reconciled",
      header: "Reconciled",
      align: "center",
      render: (t) => (
        <input
          type="checkbox"
          checked={Boolean(t.reconciled)}
          disabled={!canWrite}
          aria-label="Toggle reconciled"
          onChange={(e) => reconcileMutation.mutate({ txId: t.id, reconciled: e.target.checked })}
        />
      ),
    },
  ];

  if (isError || isPending)
    return (
      <BusinessDataState label="business accounts" failed={isError} retry={() => void refetch()} />
    );

  return (
    <div className="space-y-6">
      {canWrite && (
        <PendingBusinessWrite queue={cashQueue} canWrite={canWrite} onSynced={invalidatePosted} />
      )}
      {canWrite && (
        <PendingBusinessWrite
          queue={transferQueue}
          canWrite={canWrite}
          onSynced={invalidatePosted}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {accounts.map((a) => (
          <KpiCard
            key={a.id}
            label={`${a.name} (${a.account_type})`}
            value={formatNepaliNumber(a.current_balance_minor, currency)}
            comparison={a.bank_name || "Active business account"}
            icon={
              a.account_type === "cash" ? (
                <Wallet className="h-4 w-4 text-success" />
              ) : (
                <Landmark className="h-4 w-4 text-primary" />
              )
            }
          />
        ))}
      </div>

      <DataTable
        data={filteredTx}
        columns={columns}
        getRowKey={(t) => t.id}
        loading={isLoading}
        searchPlaceholder="Search account or note..."
        searchValue={search}
        onSearchChange={setSearch}
        emptyIcon={<Landmark className="h-5 w-5" />}
        emptyTitle="No account transactions yet"
        emptyDescription="Sales collections, purchase payouts, expenses, and transfers will be logged here."
        mobileCard={(t) => (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="text-sm font-medium truncate">{t.business_accounts?.name || "-"}</div>
              <div className="text-xs text-muted-foreground truncate">{t.note || "-"}</div>
              <div className="flex items-center gap-2">
                <StatusBadge
                  status={t.tx_type.includes("in") || t.tx_type === "opening" ? "paid" : "unpaid"}
                  label={t.tx_type.replace(/_/g, " ")}
                />
                <span className="text-[11px] text-muted-foreground">
                  {new Date(t.occurred_at).toLocaleDateString()}
                </span>
              </div>
            </div>
            <div className="text-right shrink-0 space-y-1">
              <div className="font-mono text-sm font-semibold">
                {formatNepaliNumber(t.amount_minor, currency)}
              </div>
              {canWrite && (
                <Button
                  type="button"
                  size="sm"
                  variant={t.reconciled ? "secondary" : "outline"}
                  onClick={() =>
                    reconcileMutation.mutate({ txId: t.id, reconciled: !t.reconciled })
                  }
                >
                  {t.reconciled ? "Reconciled" : "Reconcile"}
                </Button>
              )}
            </div>
          </div>
        )}
      />

      <Dialog open={addOpen && canWrite} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Cash / Bank Account</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Account Name *</Label>
              <Input
                required
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                placeholder="e.g. Nabil Current A/C"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Type</Label>
                <Select
                  value={accType}
                  onValueChange={(v: "cash" | "bank" | "wallet") => setAccType(v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank">Bank</SelectItem>
                    <SelectItem value="wallet">Digital Wallet</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Opening Balance</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={openingBal}
                  onChange={(e) => setOpeningBal(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Bank / Provider Name</Label>
              <Input
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="Optional"
              />
            </div>
            <Button type="submit" className="w-full">
              Save Account
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={
          transferOpen &&
          canWrite &&
          transferQueue.ready &&
          !transferQueue.pending &&
          !transferQueue.error
        }
        onOpenChange={setTransferOpen}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Transfer Funds</DialogTitle>
          </DialogHeader>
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
                <SelectTrigger>
                  <SelectValue placeholder="Select source" />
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
            <div className="space-y-1">
              <Label>To Account</Label>
              <Select value={toId} onValueChange={setToId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select destination" />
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
            <div className="space-y-1">
              <Label>Amount *</Label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Note</Label>
              <Input
                value={txNote}
                onChange={(e) => setTxNote(e.target.value)}
                placeholder="Cash deposit to bank"
              />
            </div>
            <Button
              type="submit"
              disabled={
                transferMutation.isPending ||
                !transferQueue.ready ||
                !!transferQueue.pending ||
                !!transferQueue.error
              }
              className="w-full"
            >
              Complete Transfer
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={manualOpen && canWrite && cashQueue.ready && !cashQueue.pending && !cashQueue.error}
        onOpenChange={setManualOpen}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record Direct Cash Inflow / Outflow</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              manualMutation.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Account</Label>
              <Select value={manAccId || accounts[0]?.id || ""} onValueChange={setManAccId}>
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Type</Label>
                <Select value={manType} onValueChange={(v: "inflow" | "outflow") => setManType(v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="inflow">Cash Inflow (+)</SelectItem>
                    <SelectItem value="outflow">Cash Outflow (-)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Amount *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={manAmount}
                  onChange={(e) => setManAmount(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Note</Label>
              <Input
                value={manNote}
                onChange={(e) => setManNote(e.target.value)}
                placeholder="Owner capital, cash withdrawal, etc."
              />
            </div>
            <Button
              type="submit"
              disabled={
                manualMutation.isPending ||
                !cashQueue.ready ||
                !!cashQueue.pending ||
                !!cashQueue.error
              }
              className="w-full"
            >
              Record Entry
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
