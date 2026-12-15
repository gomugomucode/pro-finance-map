import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createParty,
  dispatchPaymentReminder,
  getPartyLedger,
  listBusinessAccounts,
  listParties,
  recordPartyPayment,
} from "@/lib/finance.functions";
import { formatNepaliNumber } from "@/lib/business-accounting";
import { toMinor } from "@/lib/money";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Bell, BookOpen, HandCoins, Loader2, Plus, Printer } from "lucide-react";

export const Route = createFileRoute("/_authenticated/parties")({
  component: PartiesRoute,
});

function PartiesRoute() {
  const [addOpen, setAddOpen] = useState(false);

  return (
    <BusinessPageShell
      title="Customers & Suppliers (Khata)"
      subtitle="Track credit/debit ledgers, opening balances, payments, and printable party statements."
      requiredPermission="parties:read"
      actions={
        <Button size="sm" onClick={() => setAddOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Add Party
        </Button>
      }
    >
      {({ businessId, currency, can }) => (
        <PartiesContent
          businessId={businessId}
          currency={currency}
          canWrite={can("parties:write")}
          addOpen={addOpen}
          setAddOpen={setAddOpen}
        />
      )}
    </BusinessPageShell>
  );
}

function PartiesContent({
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
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(null);
  const [paymentParty, setPaymentParty] = useState<any | null>(null);

  // Add party state
  const [pType, setPType] = useState<"customer" | "supplier" | "both">("customer");
  const [pName, setPName] = useState("");
  const [pPhone, setPPhone] = useState("");
  const [pEmail, setPEmail] = useState("");
  const [pAddress, setPAddress] = useState("");
  const [pOpening, setPOpening] = useState("0");
  const [pOpeningType, setPOpeningType] = useState<"receivable" | "payable">("receivable");

  // Payment form state
  const [payDir, setPayDir] = useState<"in" | "out">("in");
  const [payAmount, setPayAmount] = useState("0");
  const [payAccId, setPayAccId] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [payNote, setPayNote] = useState("");

  const partiesQuery = useQuery({
    queryKey: ["business_parties", businessId],
    queryFn: () => listParties({ data: { business_id: businessId } }),
  });
  const accountsQuery = useQuery({
    queryKey: ["business_accounts", businessId],
    queryFn: () => listBusinessAccounts({ data: { business_id: businessId } }),
  });
  const ledgerQuery = useQuery({
    queryKey: ["party_ledger", businessId, selectedPartyId],
    queryFn: () => getPartyLedger({ data: { business_id: businessId, party_id: selectedPartyId! } }),
    enabled: Boolean(selectedPartyId),
  });

  const parties = partiesQuery.data ?? [];
  const accounts = accountsQuery.data?.accounts ?? [];

  const totalReceivable = parties
    .filter((p) => p.current_balance_minor > 0)
    .reduce((s, p) => s + p.current_balance_minor, 0);
  const totalPayable = parties
    .filter((p) => p.current_balance_minor < 0)
    .reduce((s, p) => s + Math.abs(p.current_balance_minor), 0);

  const createMutation = useMutation({
    mutationFn: () =>
      createParty({
        data: {
          business_id: businessId,
          type: pType,
          name: pName,
          phone: pPhone || null,
          email: pEmail || null,
          address: pAddress || null,
          opening_balance_minor: toMinor(Number(pOpening) || 0),
          opening_balance_type: pOpeningType,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_parties", businessId] });
      toast.success("Party created!");
      setAddOpen(false);
      setPName("");
      setPPhone("");
      setPEmail("");
      setPAddress("");
      setPOpening("0");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to create party"),
  });

  const paymentMutation = useMutation({
    mutationFn: () =>
      recordPartyPayment({
        data: {
          business_id: businessId,
          party_id: paymentParty.id,
          direction: payDir,
          amount_minor: toMinor(Number(payAmount) || 0),
          account_id: payAccId || accounts[0]?.id || null,
          payment_method: payMethod,
          note: payNote || null,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_parties", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["party_ledger", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_accounts", businessId] });
      await queryClient.invalidateQueries({ queryKey: ["business_dashboard", businessId] });
      toast.success("Payment recorded and ledger updated.");
      setPaymentParty(null);
      setPayAmount("0");
      setPayNote("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Payment failed"),
  });

  const reminderMutation = useMutation({
    mutationFn: (party: any) =>
      dispatchPaymentReminder({
        data: {
          business_id: businessId,
          party_id: party.id,
          channel: "whatsapp",
          message: `Reminder: Outstanding balance of ${formatNepaliNumber(Math.abs(party.current_balance_minor), currency)} is pending with ${party.name}.`,
        },
      }),
    onSuccess: (res) => {
      if (res.deliveryStatus === "not_configured") {
        toast.info("Reminder logged. External WhatsApp/SMS gateway is not configured in env—no message was sent.");
      } else {
        toast.success("Payment reminder queued.");
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Reminder failed"),
  });

  const filtered = parties.filter((p) => {
    const matchTab = tab === "all" || p.type === tab || p.type === "both";
    const matchSearch =
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.phone ?? "").includes(search);
    return matchTab && matchSearch;
  });

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3 no-print">
        <div className="card-elevated p-4">
          <div className="text-xs text-muted-foreground">You Will Receive (Customers)</div>
          <div className="mt-1 text-xl font-bold tabular text-primary">
            {formatNepaliNumber(totalReceivable, currency)}
          </div>
        </div>
        <div className="card-elevated p-4">
          <div className="text-xs text-muted-foreground">You Will Pay (Suppliers)</div>
          <div className="mt-1 text-xl font-bold tabular text-destructive">
            {formatNepaliNumber(totalPayable, currency)}
          </div>
        </div>
        <div className="card-elevated p-4">
          <div className="text-xs text-muted-foreground">Net Party Position</div>
          <div className="mt-1 text-xl font-bold tabular">
            {formatNepaliNumber(totalReceivable - totalPayable, currency)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="all">All Parties</TabsTrigger>
            <TabsTrigger value="customer">Customers</TabsTrigger>
            <TabsTrigger value="supplier">Suppliers</TabsTrigger>
          </TabsList>
        </Tabs>
        <Input
          placeholder="Search name or phone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
      </div>

      <div className="card-elevated overflow-x-auto no-print">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="p-3.5">Party Name</th>
              <th className="p-3.5">Type</th>
              <th className="p-3.5">Phone</th>
              <th className="p-3.5 text-right">Net Balance</th>
              <th className="p-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-xs text-muted-foreground">
                  No parties added yet.
                </td>
              </tr>
            ) : (
              filtered.map((p) => {
                const isReceivable = p.current_balance_minor > 0;
                const isPayable = p.current_balance_minor < 0;
                return (
                  <tr key={p.id} className="border-b border-border/60 hover:bg-muted/30">
                    <td className="p-3.5">
                      <div className="font-semibold">{p.name}</div>
                      {p.address && <div className="text-[11px] text-muted-foreground">{p.address}</div>}
                    </td>
                    <td className="p-3.5">
                      <Badge variant="outline" className="capitalize text-[11px]">{p.type}</Badge>
                    </td>
                    <td className="p-3.5 text-xs font-mono text-muted-foreground">{p.phone || "—"}</td>
                    <td className="p-3.5 text-right font-mono font-semibold">
                      <span className={isReceivable ? "text-primary" : isPayable ? "text-destructive" : ""}>
                        {formatNepaliNumber(Math.abs(p.current_balance_minor), currency)}
                      </span>
                      <span className="ml-1.5 text-[10px] text-muted-foreground">
                        {isReceivable ? "(To Collect)" : isPayable ? "(To Pay)" : "(Settled)"}
                      </span>
                    </td>
                    <td className="p-3.5 text-right space-x-1">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setSelectedPartyId(p.id)}>
                        <BookOpen className="mr-1 h-3 w-3" /> Ledger
                      </Button>
                      {canWrite && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => {
                              setPaymentParty(p);
                              setPayDir(isPayable ? "out" : "in");
                            }}
                          >
                            <HandCoins className="mr-1 h-3 w-3" /> Pay
                          </Button>
                          {isReceivable && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              title="Log Payment Reminder"
                              onClick={() => reminderMutation.mutate(p)}
                            >
                              <Bell className="h-3.5 w-3.5 text-warning" />
                            </Button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add Party Dialog */}
      <Dialog open={addOpen && canWrite} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Customer or Supplier</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Party Type</Label>
                <Select value={pType} onValueChange={(v: "customer" | "supplier" | "both") => setPType(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="customer">Customer</SelectItem>
                    <SelectItem value="supplier">Supplier</SelectItem>
                    <SelectItem value="both">Both</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Phone</Label>
                <Input value={pPhone} onChange={(e) => setPPhone(e.target.value)} placeholder="98XXXXXXXX" />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Name *</Label>
              <Input required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="e.g. Everest Wholesale" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Email</Label>
                <Input type="email" value={pEmail} onChange={(e) => setPEmail(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Address</Label>
                <Input value={pAddress} onChange={(e) => setPAddress(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Opening Balance</Label>
                <Input type="number" step="0.01" min="0" value={pOpening} onChange={(e) => setPOpening(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Opening Type</Label>
                <Select value={pOpeningType} onValueChange={(v: "receivable" | "payable") => setPOpeningType(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="receivable">To Collect (Receivable)</SelectItem>
                    <SelectItem value="payable">To Pay (Payable)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button type="submit" disabled={createMutation.isPending} className="w-full">
              {createMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Party
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record Payment Dialog */}
      <Dialog open={Boolean(paymentParty)} onOpenChange={(o) => !o && setPaymentParty(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record Payment — {paymentParty?.name}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              paymentMutation.mutate();
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Payment Direction</Label>
                <Select value={payDir} onValueChange={(v: "in" | "out") => setPayDir(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="in">Payment In (Received)</SelectItem>
                    <SelectItem value="out">Payment Out (Paid)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Amount *</Label>
                <Input type="number" step="0.01" min="0.01" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Account</Label>
                <Select value={payAccId || accounts[0]?.id || ""} onValueChange={setPayAccId}>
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
                <Select value={payMethod} onValueChange={setPayMethod}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="bank">Bank Transfer</SelectItem>
                    <SelectItem value="qr">QR / Wallet</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Note</Label>
              <Input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Receipt reference or note" />
            </div>
            <Button type="submit" disabled={paymentMutation.isPending} className="w-full">
              Confirm Payment
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Printable Ledger Statement Dialog */}
      <Dialog open={Boolean(selectedPartyId)} onOpenChange={(o) => !o && setSelectedPartyId(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          {ledgerQuery.data && (
            <div className="space-y-4">
              <div className="flex items-start justify-between border-b border-border pb-3">
                <div>
                  <h2 className="text-lg font-bold">{ledgerQuery.data.party.name} — Ledger Statement</h2>
                  <p className="text-xs text-muted-foreground">
                    Closing Balance:{" "}
                    <strong className="font-mono">
                      {formatNepaliNumber(Math.abs(ledgerQuery.data.party.current_balance_minor), currency)}{" "}
                      {ledgerQuery.data.party.current_balance_minor >= 0 ? "(Receivable)" : "(Payable)"}
                    </strong>
                  </p>
                </div>
                <Button size="sm" className="no-print" onClick={() => window.print()}>
                  <Printer className="mr-1.5 h-4 w-4" /> Print Statement
                </Button>
              </div>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="py-2">Date</th>
                    <th className="py-2">Particulars</th>
                    <th className="py-2 text-right">Debit (+)</th>
                    <th className="py-2 text-right">Credit (-)</th>
                    <th className="py-2 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerQuery.data.entries.map((e: any) => (
                    <tr key={e.id} className="border-b border-border/50">
                      <td className="py-2 text-muted-foreground">{new Date(e.occurred_at).toLocaleDateString()}</td>
                      <td className="py-2">{e.note || e.entry_type}</td>
                      <td className="py-2 text-right font-mono">{e.debit_minor > 0 ? formatNepaliNumber(e.debit_minor, currency) : "—"}</td>
                      <td className="py-2 text-right font-mono text-primary">{e.credit_minor > 0 ? formatNepaliNumber(e.credit_minor, currency) : "—"}</td>
                      <td className="py-2 text-right font-mono font-semibold">{formatNepaliNumber(e.running_balance_minor, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
