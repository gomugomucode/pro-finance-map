import { BusinessFilterBar } from "@/components/BusinessFilterBar";
import { invalidateBusinessRecords } from "@/lib/business-query-cache";
import { BusinessDataState } from "@/components/BusinessDataState";
import { useProfile } from "@/hooks/useProfile";
import { useBusinessWrite } from "@/hooks/useBusinessWrite";
import { PendingBusinessWrite } from "@/components/PendingBusinessWrite";
import { createFileRoute } from "@tanstack/react-router";
import { validateCreateSearch } from "@/lib/business-workflows";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createParty,
  createPartyFollowup,
  setPartyReminderConsent,
  getPartyLedger,
  listBusinessAccounts,
  listParties,
  updateParty,
} from "@/lib/finance.functions";
import { downloadCsvFile } from "@/lib/csv-export";
import { reminderLinks } from "@/lib/payment-reminder";
import { formatNepaliNumber } from "@/lib/business-accounting";
import { toMinor } from "@/lib/money";
import { PartyStatementShare } from "@/components/PartyStatementShare";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { DataColumn, DataTable, KpiCard, StatusBadge } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { Bell, BookOpen, HandCoins, Loader2, Pencil, Plus, Printer, Users } from "lucide-react";

export const Route = createFileRoute("/_authenticated/parties")({
  validateSearch: validateCreateSearch,
  component: PartiesRoute,
});

function PartiesRoute() {
  const { profile } = useProfile();
  const { create } = Route.useSearch();
  const navigate = Route.useNavigate();
  const addOpen = create === true;
  const setAddOpen = (value: boolean) => {
    void navigate({ search: value ? { create: true } : {}, replace: true });
  };

  return (
    <BusinessPageShell
      title="Customers & Suppliers"
      subtitle="Track credit/debit ledgers, opening balances, payment collections, and printable statements."
      requiredPermission="parties:read"
      actionPermission="parties:write"
      actions={
        <Button size="sm" onClick={() => setAddOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Add Party
        </Button>
      }
    >
      {({ businessId, currency, can, roleName }) =>
        profile?.id ? (
          <PartiesContent
            userId={profile.id}
            key={profile.id + businessId}
            businessId={businessId}
            currency={currency}
            canWrite={can("parties:write")}
            canShare={roleName === "Owner"}
            addOpen={addOpen}
            setAddOpen={setAddOpen}
          />
        ) : (
          <p role="status">Checking signed-in user…</p>
        )
      }
    </BusinessPageShell>
  );
}

function PartiesContent({
  userId,
  businessId,
  currency,
  canWrite,
  canShare,
  addOpen,
  setAddOpen,
}: {
  userId: string;
  businessId: string;
  currency: string;
  canWrite: boolean;
  canShare: boolean;
  addOpen: boolean;
  setAddOpen: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const canPay = canWrite;
  const paymentQueue = useBusinessWrite(userId, businessId, "payment");
  const [tab, setTab] = useState("all");
  const [balanceFilter, setBalanceFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(null);
  const [paymentParty, setPaymentParty] = useState<any | null>(null);
  const [reminderParty, setReminderParty] = useState<any | null>(null);
  const [editParty, setEditParty] = useState<any | null>(null);

  const [pType, setPType] = useState<"customer" | "supplier" | "both">("customer");
  const [pName, setPName] = useState("");
  const [pPhone, setPPhone] = useState("");
  const [pEmail, setPEmail] = useState("");
  const [pAddress, setPAddress] = useState("");
  const [pOpening, setPOpening] = useState("0");
  const [pOpeningType, setPOpeningType] = useState<"receivable" | "payable">("receivable");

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
    queryFn: () =>
      getPartyLedger({ data: { business_id: businessId, party_id: selectedPartyId! } }),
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
      await invalidateBusinessRecords(queryClient, businessId);
      toast.success("Party created.");
      setAddOpen(false);
      setPName("");
      setPPhone("");
      setPEmail("");
      setPAddress("");
      setPOpening("0");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to create party"),
  });

  const editMutation = useMutation({
    mutationFn: () =>
      updateParty({
        data: {
          business_id: businessId,
          party_id: editParty.id,
          type: editParty.type,
          name: editParty.name,
          phone: editParty.phone || null,
          email: editParty.email || null,
          address: editParty.address || null,
          tax_number: editParty.tax_number || null,
        },
      }),
    onSuccess: async () => {
      await invalidateBusinessRecords(queryClient, businessId);
      toast.success("Party updated.");
      setEditParty(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Update failed"),
  });

  const paymentMutation = useMutation({
    networkMode: "always",
    mutationFn: () =>
      paymentQueue.submit({
        business_id: businessId,
        party_id: paymentParty.id,
        direction: payDir,
        amount_minor: toMinor(Number(payAmount) || 0),
        account_id: payAccId || accounts[0]?.id || null,
        payment_method: payMethod,
        note: payNote || null,
      }),
    onSuccess: async (result) => {
      if (!result) {
        toast.info("Saved in this tab; sync after reconnecting.");
        setPaymentParty(null);
        return;
      }
      await invalidateBusinessRecords(queryClient, businessId);
      toast.success("Payment recorded and ledger updated.");
      setPaymentParty(null);
      setPayAmount("0");
      setPayNote("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Payment failed"),
  });

  const reminderText = reminderParty
    ? `Hello ${reminderParty.name}, this is a friendly payment reminder for your outstanding balance of ${formatNepaliNumber(reminderParty.current_balance_minor, currency)}. Please contact us if you have any questions. Thank you.`
    : "";
  const links = reminderLinks(reminderParty?.phone, reminderText);
  const consent = useMutation({
    mutationFn: ({ channel, enabled }: { channel: "sms" | "whatsapp"; enabled: boolean }) =>
      setPartyReminderConsent({
        data: { business_id: businessId, party_id: reminderParty.id, channel, enabled },
      }),
    onSuccess: () =>
      toast.success("Reminder preference saved. Delivery requires a configured worker."),
    onError: (err) => toast.error(err instanceof Error ? err.message : "Unable to save consent."),
  });
  const followup = useMutation({
    mutationFn: (partyId: string) =>
      createPartyFollowup({ data: { business_id: businessId, party_id: partyId } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["business_notifications", businessId] });
      toast.success("In-app follow-up saved for today. No customer message sent.");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save follow-up"),
  });
  const filtered = parties.filter((p) => {
    const matchTab = tab === "all" || p.type === tab || p.type === "both";
    const matchBal =
      balanceFilter === "all" ||
      (balanceFilter === "receivable" && p.current_balance_minor > 0) ||
      (balanceFilter === "payable" && p.current_balance_minor < 0) ||
      (balanceFilter === "settled" && p.current_balance_minor === 0);
    const matchSearch =
      !search ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.phone ?? "").includes(search);
    return matchTab && matchBal && matchSearch;
  });

  const columns: DataColumn<any>[] = [
    {
      key: "name",
      header: "Party",
      sortValue: (p) => p.name,
      render: (p) => (
        <div>
          <div className="font-medium">{p.name}</div>
          {p.address && <div className="text-[11px] text-muted-foreground">{p.address}</div>}
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      sortValue: (p) => p.type,
      render: (p) => <StatusBadge status="draft" label={p.type} />,
    },
    {
      key: "phone",
      header: "Contact",
      render: (p) => (
        <span className="font-mono text-xs text-muted-foreground">{p.phone || "—"}</span>
      ),
    },
    {
      key: "balance",
      header: "Balance",
      align: "right",
      sortValue: (p) => p.current_balance_minor,
      render: (p) => {
        const isRec = p.current_balance_minor > 0;
        const isPay = p.current_balance_minor < 0;
        return (
          <div className="text-right">
            <span
              className={`font-mono font-semibold ${isRec ? "text-success" : isPay ? "text-destructive" : "text-muted-foreground"}`}
            >
              {formatNepaliNumber(Math.abs(p.current_balance_minor), currency)}
            </span>
            <div className="text-[10px] text-muted-foreground">
              {isRec ? "To collect" : isPay ? "To pay" : "Settled"}
            </div>
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (p) => (
        <div className="inline-flex items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={() => setSelectedPartyId(p.id)}
          >
            <BookOpen className="mr-1 h-3 w-3" /> Ledger
          </Button>
          {canWrite && (
            <>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                title="Edit"
                onClick={() => setEditParty({ ...p })}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                disabled={
                  !canPay || !paymentQueue.ready || !!paymentQueue.pending || !!paymentQueue.error
                }
                onClick={() => {
                  setPaymentParty(p);
                  setPayDir(p.current_balance_minor < 0 ? "out" : "in");
                }}
              >
                <HandCoins className="mr-1 h-3 w-3" /> Pay
              </Button>
              {(p.current_balance_minor > 0 || (canShare && p.type !== "supplier")) && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  title="Reminder"
                  onClick={() => setReminderParty(p)}
                >
                  <Bell className="h-3.5 w-3.5 text-warning" />
                </Button>
              )}
            </>
          )}
        </div>
      ),
    },
  ];

  if (partiesQuery.isError || partiesQuery.isPending)
    return (
      <BusinessDataState
        label="parties"
        failed={partiesQuery.isError}
        retry={() => void partiesQuery.refetch()}
      />
    );

  return (
    <div className="space-y-6">
      {canPay && (
        <PendingBusinessWrite
          queue={paymentQueue}
          canWrite={canPay}
          onSynced={async () => {
            await queryClient.invalidateQueries();
          }}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-3 no-print">
        <KpiCard
          label="Receivable (To Collect)"
          value={formatNepaliNumber(totalReceivable, currency)}
          trendTone="positive"
        />
        <KpiCard
          label="Payable (To Pay)"
          value={formatNepaliNumber(totalPayable, currency)}
          trendTone="negative"
        />
        <KpiCard
          label="Net Khata Position"
          value={formatNepaliNumber(totalReceivable - totalPayable, currency)}
        />
      </div>

      <div className="space-y-2">
        <h2 className="text-base font-semibold">Party directory</h2>
        <BusinessFilterBar
          label="Filter parties by balance"
          value={balanceFilter}
          onChange={setBalanceFilter}
          options={[
            { value: "all", label: "All balances" },
            { value: "receivable", label: "To collect" },
            { value: "payable", label: "To pay" },
            { value: "settled", label: "Settled" },
          ]}
        />
      </div>
      <DataTable
        data={filtered}
        columns={columns}
        getRowKey={(p) => p.id}
        loading={partiesQuery.isLoading}
        searchPlaceholder="Search name or phone..."
        searchValue={search}
        onSearchChange={setSearch}
        emptyIcon={<Users className="h-5 w-5" />}
        emptyTitle="No customers or suppliers yet"
        emptyDescription="Add a customer or supplier to track invoices, bills, and running credit balances."
        emptyAction={
          canWrite ? (
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Add Party
            </Button>
          ) : undefined
        }
        toolbar={
          <>
            <Tabs value={tab} onValueChange={setTab} className="w-full sm:w-auto">
              <TabsList className="w-full sm:w-auto">
                <TabsTrigger value="all" className="text-xs flex-1 sm:flex-none">
                  All
                </TabsTrigger>
                <TabsTrigger value="customer" className="text-xs flex-1 sm:flex-none">
                  Customers
                </TabsTrigger>
                <TabsTrigger value="supplier" className="text-xs flex-1 sm:flex-none">
                  Suppliers
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </>
        }
        mobileCard={(p) => {
          const isRec = p.current_balance_minor > 0;
          const isPay = p.current_balance_minor < 0;
          return (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{p.name}</div>
                  <div className="font-mono text-xs text-muted-foreground capitalize">
                    {p.phone || p.type}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`font-mono text-sm font-semibold ${isRec ? "text-success" : isPay ? "text-destructive" : "text-muted-foreground"}`}
                  >
                    {formatNepaliNumber(Math.abs(p.current_balance_minor), currency)}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {isRec ? "To collect" : isPay ? "To pay" : "Settled"}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button size="sm" variant="outline" onClick={() => setSelectedPartyId(p.id)}>
                  <BookOpen className="mr-1.5 h-3.5 w-3.5" /> Ledger
                </Button>
                {canWrite && (
                  <>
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
                        setPaymentParty(p);
                        setPayDir(p.current_balance_minor < 0 ? "out" : "in");
                      }}
                    >
                      <HandCoins className="mr-1.5 h-3.5 w-3.5" /> Pay
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditParty({ ...p })}>
                      <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                    </Button>
                    {(p.current_balance_minor > 0 || (canShare && p.type !== "supplier")) && (
                      <Button size="sm" variant="ghost" onClick={() => setReminderParty(p)}>
                        <Bell className="mr-1 h-3.5 w-3.5 text-warning" /> Remind
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        }}
      />

      {/* Party Ledger Timeline Drawer */}
      <Sheet open={Boolean(selectedPartyId)} onOpenChange={(o) => !o && setSelectedPartyId(null)}>
        <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
          {ledgerQuery.isError && (
            <p role="alert" className="text-sm text-destructive">
              Unable to load the complete ledger.{" "}
              <Button size="sm" variant="outline" onClick={() => ledgerQuery.refetch()}>
                Retry
              </Button>
            </p>
          )}
          {ledgerQuery.data && !ledgerQuery.isError && (
            <div className="space-y-5 py-2">
              <div className="flex items-start justify-between border-b border-border pb-4">
                <div>
                  <h2 className="text-lg font-semibold">{ledgerQuery.data.party.name}</h2>
                  <p className="text-xs text-muted-foreground">
                    {[ledgerQuery.data.party.phone, ledgerQuery.data.party.address]
                      .filter(Boolean)
                      .join(" · ") || "Party Khata Statement"}
                  </p>
                  <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs">
                    <span>Closing Balance:</span>
                    <strong className="font-mono">
                      {formatNepaliNumber(
                        Math.abs(ledgerQuery.data.party.current_balance_minor),
                        currency,
                      )}{" "}
                      {ledgerQuery.data.party.current_balance_minor >= 0
                        ? "(Receivable)"
                        : "(Payable)"}
                    </strong>
                  </div>
                </div>
                <div className="flex flex-col gap-2 no-print">
                  <Button size="sm" variant="outline" onClick={() => window.print()}>
                    <Printer className="mr-1.5 h-3.5 w-3.5" /> Print statement
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const statement = ledgerQuery.data;
                      if (!statement) return;
                      downloadCsvFile("party-statement.csv", [
                        ["Party", statement.party.name, "Currency", currency],
                        ["Date", "Particulars", "Debit", "Credit", "Balance"],
                        ...statement.entries.map((e: any) => [
                          e.occurred_at,
                          e.note || e.entry_type,
                          Number(e.debit_minor) / 100,
                          Number(e.credit_minor) / 100,
                          Number(e.running_balance_minor) / 100,
                        ]),
                        [
                          "Current balance",
                          "",
                          "",
                          "",
                          Number(statement.party.current_balance_minor) / 100,
                        ],
                      ]);
                    }}
                  >
                    Download CSV
                  </Button>
                </div>
              </div>

              {canShare && selectedPartyId && (
                <PartyStatementShare
                  key={`${businessId}:${selectedPartyId}`}
                  businessId={businessId}
                  partyId={selectedPartyId}
                />
              )}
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
                  {ledgerQuery.data.entries.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-muted-foreground">
                        No ledger entries yet.
                      </td>
                    </tr>
                  ) : (
                    ledgerQuery.data.entries.map((e: any) => (
                      <tr key={e.id} className="border-b border-border/50">
                        <td className="py-2.5 text-muted-foreground">
                          {new Date(e.occurred_at).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 font-medium">{e.note || e.entry_type}</td>
                        <td className="py-2.5 text-right font-mono">
                          {e.debit_minor > 0 ? formatNepaliNumber(e.debit_minor, currency) : "—"}
                        </td>
                        <td className="py-2.5 text-right font-mono text-success">
                          {e.credit_minor > 0 ? formatNepaliNumber(e.credit_minor, currency) : "—"}
                        </td>
                        <td className="py-2.5 text-right font-mono font-semibold">
                          {formatNepaliNumber(e.running_balance_minor, currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog
        open={Boolean(reminderParty)}
        onOpenChange={(open) => !open && setReminderParty(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Prepare payment reminder</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Review recipient and balance before sharing. Automatic delivery requires owner-recorded
            consent and a configured messaging worker; delivery is not guaranteed.
          </p>
          <p className="text-sm font-medium">
            {reminderParty?.name} · {reminderParty?.phone || "No phone saved"}
          </p>
          <p className="whitespace-pre-wrap rounded border bg-muted p-3 text-sm">{reminderText}</p>
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(reminderText);
                toast.success("Reminder copied.");
              } catch {
                toast.error("Unable to copy. Select the reminder text manually.");
              }
            }}
          >
            Copy reminder
          </Button>
          {links ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <Button asChild>
                <a href={links.whatsapp} target="_blank" rel="noopener noreferrer">
                  Open WhatsApp draft
                </a>
              </Button>
              <Button asChild variant="outline">
                <a href={links.sms}>Open SMS draft</a>
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Save the customer's phone with its international country code to open message drafts.
            </p>
          )}
          {canShare && reminderParty?.type !== "supplier" && (
            <section className="space-y-2 border rounded p-3">
              <h3 className="font-medium text-sm">Automatic weekly reminders</h3>
              <p className="text-xs text-muted-foreground">
                Enable only after the customer explicitly agrees to this channel. Revoke immediately
                if they opt out. Phone changes cancel consent.
              </p>
              {(["sms", "whatsapp"] as const).map((channel) => (
                <div key={channel} className="flex flex-wrap gap-2 items-center">
                  <span className="text-sm flex-1">{channel === "sms" ? "SMS" : "WhatsApp"}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={consent.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Confirm this customer explicitly consented to weekly payment reminders on this channel.",
                        )
                      )
                        consent.mutate({ channel, enabled: true });
                    }}
                  >
                    Record consent
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={consent.isPending}
                    onClick={() => consent.mutate({ channel, enabled: false })}
                  >
                    Revoke
                  </Button>
                </div>
              ))}
            </section>
          )}
          <Button
            variant="outline"
            disabled={
              !canWrite ||
              !reminderParty ||
              reminderParty.current_balance_minor <= 0 ||
              followup.isPending
            }
            onClick={() => reminderParty && followup.mutate(reminderParty.id)}
          >
            {followup.isPending ? "Saving…" : "Save in-app follow-up for today"}
          </Button>
        </DialogContent>
      </Dialog>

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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Type</Label>
                <Select
                  value={pType}
                  onValueChange={(v: "customer" | "supplier" | "both") => setPType(v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="customer">Customer</SelectItem>
                    <SelectItem value="supplier">Supplier</SelectItem>
                    <SelectItem value="both">Both</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Phone</Label>
                <Input
                  value={pPhone}
                  onChange={(e) => setPPhone(e.target.value)}
                  placeholder="98XXXXXXXX"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Name *</Label>
              <Input required value={pName} onChange={(e) => setPName(e.target.value)} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Email</Label>
                <Input type="email" value={pEmail} onChange={(e) => setPEmail(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Address</Label>
                <Input value={pAddress} onChange={(e) => setPAddress(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Opening Balance</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={pOpening}
                  onChange={(e) => setPOpening(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>Balance Type</Label>
                <Select
                  value={pOpeningType}
                  onValueChange={(v: "receivable" | "payable") => setPOpeningType(v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="receivable">Receivable (+)</SelectItem>
                    <SelectItem value="payable">Payable (-)</SelectItem>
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

      {/* Edit Party Dialog */}
      <Dialog open={Boolean(editParty)} onOpenChange={(o) => !o && setEditParty(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Party</DialogTitle>
          </DialogHeader>
          {editParty && (
            <form
              className="space-y-3 mt-2"
              onSubmit={(e) => {
                e.preventDefault();
                editMutation.mutate();
              }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Type</Label>
                  <Select
                    value={editParty.type}
                    onValueChange={(v) => setEditParty({ ...editParty, type: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="customer">Customer</SelectItem>
                      <SelectItem value="supplier">Supplier</SelectItem>
                      <SelectItem value="both">Both</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Phone</Label>
                  <Input
                    value={editParty.phone ?? ""}
                    onChange={(e) => setEditParty({ ...editParty, phone: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Name *</Label>
                <Input
                  required
                  value={editParty.name}
                  onChange={(e) => setEditParty({ ...editParty, name: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Email</Label>
                  <Input
                    type="email"
                    value={editParty.email ?? ""}
                    onChange={(e) => setEditParty({ ...editParty, email: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Address</Label>
                  <Input
                    value={editParty.address ?? ""}
                    onChange={(e) => setEditParty({ ...editParty, address: e.target.value })}
                  />
                </div>
              </div>
              <Button type="submit" disabled={editMutation.isPending} className="w-full">
                Save Changes
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Payment Dialog */}
      <Dialog
        open={
          Boolean(paymentParty) &&
          canPay &&
          paymentQueue.ready &&
          !paymentQueue.pending &&
          !paymentQueue.error
        }
        onOpenChange={(o) => !o && setPaymentParty(null)}
      >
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Direction</Label>
                <Select value={payDir} onValueChange={(v: "in" | "out") => setPayDir(v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="in">Payment In (Received)</SelectItem>
                    <SelectItem value="out">Payment Out (Paid)</SelectItem>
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
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Account</Label>
                <Select value={payAccId || accounts[0]?.id || ""} onValueChange={setPayAccId}>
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
              <div className="space-y-1">
                <Label>Method</Label>
                <Select value={payMethod} onValueChange={setPayMethod}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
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
              <Input
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="Reference or note"
              />
            </div>
            <Button
              type="submit"
              disabled={
                paymentMutation.isPending ||
                !canPay ||
                !paymentQueue.ready ||
                !!paymentQueue.pending ||
                !!paymentQueue.error
              }
              className="w-full"
            >
              Confirm Payment
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
