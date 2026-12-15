import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RealtimeProvider, useLiveQuery } from "@neon/realtime-react";
import type { SealedLiveQuery } from "@neon/realtime/client";
import {
  askNeonAiCopilot,
  checkNeonAiGatewayStatus,
  createNeonLedgerEntry,
  deleteNeonDocument,
  getNeonBusinessWorkspace,
  getNeonDocumentSignedUrl,
  invokeNeonFunctionAction,
  sealNeonActivityFeed,
} from "@/functions/neon";
import { getNeonAuthJwt } from "@/integrations/neon/auth";
import { createNeonRealtimeBrowserClient } from "@/integrations/neon/realtime-browser";
import type { NeonActivityEventRow } from "@/integrations/neon/realtime.server";
import { formatNepaliNumber } from "@/lib/business-accounting";
import { KpiCard, PageHeader, StatusBadge } from "@/components/ds";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  Activity,
  Bot,
  Cloud,
  Database,
  Eye,
  FileText,
  Loader2,
  Plus,
  Radio,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from "lucide-react";

function LiveActivityFeed({
  sealedQuery,
  initialData,
  latestTxid,
}: {
  sealedQuery: SealedLiveQuery<NeonActivityEventRow>;
  initialData: NeonActivityEventRow[];
  latestTxid: string | null;
}) {
  const refreshQuery = useCallback(async () => {
    const res = await fetch("/api/neon/realtime-seal", { method: "POST" });
    if (res.ok) {
      return (await res.json()) as SealedLiveQuery<NeonActivityEventRow>;
    }
    return (await sealNeonActivityFeed()) as SealedLiveQuery<NeonActivityEventRow>;
  }, []);

  const { data, status, error, utils } = useLiveQuery(sealedQuery, {
    refreshQuery,
    initialData,
  });

  useEffect(() => {
    if (!latestTxid || status !== "live") return;
    utils.awaitTxId(latestTxid, 10_000).catch(() => {
      // Timeout if WebSocket reconnects during transition; snapshot catches up
    });
  }, [latestTxid, status, utils]);

  const rows = data ?? initialData;
  const badgeStatus = status === "live" ? "active" : status === "error" ? "failed" : "partial";

  return (
    <div className="card-elevated p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">Live Activity Feed (Neon Realtime)</h3>
        </div>
        <div data-testid="neon-realtime-status">
          <StatusBadge status={badgeStatus} label={status} />
        </div>
      </div>

      {status === "error" && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          Realtime stream error: {error?.message || "Subscription stopped"}
        </div>
      )}

      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground py-6 text-center">
          No activity yet. Add a ledger entry or upload a receipt to observe live SQL updates.
        </p>
      ) : (
        <ul className="divide-y divide-border" data-testid="neon-realtime-list">
          {rows.slice(0, 8).map((ev) => (
            <li key={ev.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <p className="font-medium truncate">{ev.title}</p>
                <p className="text-[11px] text-muted-foreground">
                  {ev.event_type} · {new Date(ev.created_at).toLocaleString()}
                </p>
              </div>
              {Number(ev.amount_minor) > 0 && (
                <span className="font-mono font-semibold tabular-nums shrink-0">
                  {formatNepaliNumber(Number(ev.amount_minor), ev.currency)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function NeonWorkspacePanel() {
  const queryClient = useQueryClient();
  const [realtimeClient] = useState(() => createNeonRealtimeBrowserClient());
  const [latestTxid, setLatestTxid] = useState<string | null>(null);

  // Ledger Entry state
  const [entryType, setEntryType] = useState<
    "sale" | "purchase" | "expense" | "payment_in" | "payment_out"
  >("sale");
  const [partyName, setPartyName] = useState("");
  const [category, setCategory] = useState("Retail Sales");
  const [amountNpr, setAmountNpr] = useState("1250");
  const [notes, setNotes] = useState("");

  // Upload state
  const [uploading, setUploading] = useState(false);

  // Function & AI Gateway state
  const [fnResult, setFnResult] = useState<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState("Summarize my current sales vs expenses.");
  const [aiReply, setAiReply] = useState<{
    ok: boolean;
    status: number;
    text: string;
  } | null>(null);

  const workspaceQuery = useQuery({
    queryKey: ["neon_business_workspace"],
    queryFn: () => getNeonBusinessWorkspace(),
  });

  const aiStatusQuery = useQuery({
    queryKey: ["neon_ai_gateway_models"],
    queryFn: () => checkNeonAiGatewayStatus(),
  });

  const addEntryMutation = useMutation({
    mutationFn: async () => {
      const parsedAmount = Number(amountNpr);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        throw new Error("Enter a positive amount.");
      }
      return createNeonLedgerEntry({
        data: {
          entry_type: entryType,
          party_name: partyName,
          category,
          amount_minor: Math.round(parsedAmount * 100),
          currency: workspaceQuery.data?.business.currency || "NPR",
          payment_status: "paid",
          notes,
        },
      });
    },
    onSuccess: (res) => {
      setLatestTxid(res.txid);
      setPartyName("");
      setNotes("");
      queryClient.invalidateQueries({ queryKey: ["neon_business_workspace"] });
      toast.success(`Saved to Lakebase Postgres (txid ${res.txid})`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to save entry"),
  });

  const fnMutation = useMutation({
    mutationFn: async (slug: "hello" | "khataapi") => {
      const token = await getNeonAuthJwt();
      if (slug === "khataapi") {
        return invokeNeonFunctionAction({
          data: { slug: "khataapi", path: "/summary", bearerToken: token ?? undefined },
        });
      }
      return invokeNeonFunctionAction({ data: { slug: "hello", path: "/" } });
    },
    onSuccess: (res) => {
      setFnResult(JSON.stringify(res, null, 2));
      if (res.ok) {
        toast.success(`Neon Function responded (${res.status})`);
      } else {
        toast.error(`Neon Function returned ${res.status}`);
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Function call failed"),
  });

  const aiAskMutation = useMutation({
    mutationFn: () => askNeonAiCopilot({ data: { prompt: aiPrompt } }),
    onSuccess: (res) => {
      if (res.ok) {
        setAiReply({ ok: true, status: res.status, text: res.reply || "No reply" });
      } else {
        setAiReply({
          ok: false,
          status: res.status,
          text: res.error || `AI Gateway HTTP ${res.status}`,
        });
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "AI Gateway error"),
  });

  const deleteDocMutation = useMutation({
    mutationFn: (documentId: string) => deleteNeonDocument({ data: { document_id: documentId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["neon_business_workspace"] });
      toast.success("Deleted from Object Storage & Postgres.");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Delete failed"),
  });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("docType", "receipt");
      const res = await fetch("/api/neon/upload", { method: "POST", body: formData });
      const json = (await res.json()) as { error?: string; txid?: string };
      if (!res.ok) throw new Error(json.error || `Upload failed (${res.status})`);
      if (json.txid) setLatestTxid(json.txid);
      queryClient.invalidateQueries({ queryKey: ["neon_business_workspace"] });
      toast.success("Uploaded to Neon Object Storage (uploads)");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handlePreviewDoc = async (docId: string) => {
    try {
      const { signedUrl } = await getNeonDocumentSignedUrl({ data: { document_id: docId } });
      window.open(signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sign download URL");
    }
  };

  if (workspaceQuery.isLoading) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <KpiCard key={i} label="" value="" loading />
          ))}
        </div>
      </div>
    );
  }

  if (workspaceQuery.isError || !workspaceQuery.data) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="card-elevated p-6 border-destructive/40">
          <h2 className="text-base font-semibold text-destructive">Workspace load failed</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {workspaceQuery.error instanceof Error
              ? workspaceQuery.error.message
              : "Could not load Lakebase Postgres workspace."}
          </p>
        </div>
      </div>
    );
  }

  const { user, business, entries, documents, realtimeSeed } = workspaceQuery.data;
  const salesTotalMinor = entries
    .filter((e) => e.entry_type === "sale")
    .reduce((s, e) => s + e.amount_minor, 0);
  const purchasesTotalMinor = entries
    .filter((e) => e.entry_type === "purchase")
    .reduce((s, e) => s + e.amount_minor, 0);
  const expensesTotalMinor = entries
    .filter((e) => e.entry_type === "expense")
    .reduce((s, e) => s + e.amount_minor, 0);
  const netProfitMinor = salesTotalMinor - purchasesTotalMinor - expensesTotalMinor;

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <PageHeader
        title={business.name}
        subtitle={`Neon Auth: ${user.email || user.id} · Currency: ${business.currency}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="gap-1.5 text-xs">
              <Database className="h-3.5 w-3.5 text-primary" />
              Lakebase Postgres
            </Badge>
            <Badge variant="outline" className="gap-1.5 text-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-success" />
              Neon Auth ({user.source})
            </Badge>
          </div>
        }
      />

      {/* 4 KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Sales"
          value={formatNepaliNumber(salesTotalMinor, business.currency)}
          icon={<Activity className="h-4 w-4" />}
          trendTone="positive"
        />
        <KpiCard
          label="Purchases"
          value={formatNepaliNumber(purchasesTotalMinor, business.currency)}
          icon={<Database className="h-4 w-4" />}
        />
        <KpiCard
          label="Operating Expenses"
          value={formatNepaliNumber(expensesTotalMinor, business.currency)}
          icon={<Cloud className="h-4 w-4" />}
          trendTone="neutral"
        />
        <KpiCard
          label="Net Operating Margin"
          value={formatNepaliNumber(netProfitMinor, business.currency)}
          icon={<Zap className="h-4 w-4" />}
          trendTone={netProfitMinor >= 0 ? "positive" : "negative"}
        />
      </div>

      {/* Main 2-column grid: Postgres Ledger + Realtime */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7 space-y-6">
          {/* Quick Ledger Entry Form */}
          <div className="card-elevated p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Record Transaction (Lakebase Postgres)</h3>
              <span className="text-xs text-muted-foreground">Persists & emits Realtime txid</span>
            </div>
            <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="neon-entry-type">Type</Label>
                <Select
                  value={entryType}
                  onValueChange={(v) => setEntryType(v as typeof entryType)}
                >
                  <SelectTrigger id="neon-entry-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sale">Sale</SelectItem>
                    <SelectItem value="purchase">Purchase</SelectItem>
                    <SelectItem value="expense">Expense</SelectItem>
                    <SelectItem value="payment_in">Payment In</SelectItem>
                    <SelectItem value="payment_out">Payment Out</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="neon-party">Party / Vendor</Label>
                <Input
                  id="neon-party"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  placeholder="Himalayan Traders"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="neon-category">Category</Label>
                <Input
                  id="neon-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Retail Sales"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="neon-amount">Amount ({business.currency})</Label>
                <Input
                  id="neon-amount"
                  type="number"
                  min="1"
                  step="0.01"
                  value={amountNpr}
                  onChange={(e) => setAmountNpr(e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1 space-y-1">
                <Label htmlFor="neon-notes">Notes</Label>
                <Input
                  id="neon-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Invoice reference or remarks"
                />
              </div>
              <Button
                type="button"
                onClick={() => addEntryMutation.mutate()}
                disabled={addEntryMutation.isPending}
                data-testid="neon-save-entry-btn"
              >
                {addEntryMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <Plus className="h-4 w-4 mr-1.5" />
                )}
                Save to Postgres
              </Button>
            </div>
          </div>

          {/* Persisted Postgres Entries Table */}
          <div className="card-elevated overflow-hidden">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
              <h3 className="text-sm font-semibold">Recent Ledger Entries ({entries.length})</h3>
            </div>
            {entries.length === 0 ? (
              <p className="p-6 text-xs text-muted-foreground text-center">
                No entries recorded yet. Save one above to verify Lakebase Postgres persistence.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">Type</th>
                      <th className="px-4 py-2.5 text-left font-medium">Party & Category</th>
                      <th className="px-4 py-2.5 text-left font-medium">Date</th>
                      <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border" data-testid="neon-entries-table">
                    {entries.slice(0, 10).map((row) => (
                      <tr key={row.id} className="hover:bg-muted/30">
                        <td className="px-4 py-2.5 capitalize font-medium">
                          {row.entry_type.replace("_", " ")}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium">{row.party_name || row.category}</div>
                          {row.notes && (
                            <div className="text-[11px] text-muted-foreground">{row.notes}</div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground">{row.occurred_on}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                          {formatNepaliNumber(row.amount_minor, row.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Realtime + Object Storage + Functions + AI Gateway */}
        <div className="min-w-0 lg:col-span-5 space-y-6">
          {realtimeClient ? (
            <RealtimeProvider client={realtimeClient}>
              <LiveActivityFeed
                key={realtimeSeed.sealedQuery.queryFingerprint}
                sealedQuery={realtimeSeed.sealedQuery}
                initialData={realtimeSeed.initialData}
                latestTxid={latestTxid}
              />
            </RealtimeProvider>
          ) : (
            <div className="card-elevated p-5 text-xs text-muted-foreground">
              VITE_NEON_REALTIME_URL is not configured in client environment.
            </div>
          )}

          {/* Object Storage Panel */}
          <div className="card-elevated p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 text-primary shrink-0" />
                <h3 className="text-sm font-semibold truncate">Object Storage (uploads)</h3>
              </div>
              <label className="inline-flex min-h-11 sm:min-h-0 items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-xs font-medium cursor-pointer hover:bg-muted shrink-0">
                {uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>Upload Receipt</span>
                <input
                  type="file"
                  className="hidden"
                  onChange={handleUpload}
                  disabled={uploading}
                  data-testid="neon-upload-input"
                />
              </label>
            </div>
            {documents.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-3">
                No files uploaded yet. Private bucket objects open via presigned S3 URLs.
              </p>
            ) : (
              <ul className="divide-y divide-border" data-testid="neon-documents-list">
                {documents.slice(0, 5).map((doc) => (
                  <li key={doc.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{doc.file_name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {Math.max(1, Math.round(doc.size_bytes / 1024))} KB · {doc.doc_type}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 sm:h-7 sm:w-7"
                        onClick={() => handlePreviewDoc(doc.id)}
                        title="Open presigned URL"
                      >
                        <Eye className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 sm:h-7 sm:w-7 text-destructive"
                        onClick={() => deleteDocMutation.mutate(doc.id)}
                        title="Delete object"
                      >
                        <Trash2 className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Neon Functions Panel */}
          <div className="card-elevated p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Zap className="h-4 w-4 text-primary shrink-0" />
                <h3 className="text-sm font-semibold">Neon Functions</h3>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fnMutation.mutate("hello")}
                  disabled={fnMutation.isPending}
                >
                  Invoke hello
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => fnMutation.mutate("khataapi")}
                  disabled={fnMutation.isPending}
                  data-testid="neon-invoke-khataapi-btn"
                >
                  Invoke khataapi /summary
                </Button>
              </div>
            </div>
            {fnResult && (
              <pre className="rounded-lg bg-muted p-3 text-[11px] overflow-x-auto max-h-40 font-mono">
                {fnResult}
              </pre>
            )}
          </div>

          {/* Neon AI Gateway Copilot */}
          <div className="card-elevated p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="h-4 w-4 text-primary shrink-0" />
                <h3 className="text-sm font-semibold">Neon AI Gateway Copilot</h3>
              </div>
              {aiStatusQuery.data && (
                <StatusBadge
                  status={
                    aiStatusQuery.data.ok && aiStatusQuery.data.enabledCount > 0
                      ? "active"
                      : "partial"
                  }
                  label={
                    aiStatusQuery.data.ok
                      ? aiStatusQuery.data.enabledCount > 0
                        ? `${aiStatusQuery.data.enabledCount} enabled`
                        : `${aiStatusQuery.data.models.length} listed (credits needed)`
                      : `HTTP ${aiStatusQuery.data.status}`
                  }
                />
              )}
            </div>
            {aiStatusQuery.data &&
              (!aiStatusQuery.data.ok || aiStatusQuery.data.enabledCount === 0) && (
                <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
                  <strong>AI Gateway status ({aiStatusQuery.data.status}):</strong>{" "}
                  {aiStatusQuery.data.error ||
                    aiStatusQuery.data.unavailableReason ||
                    "AI Gateway credits required to invoke models."}
                </div>
              )}
            <div className="flex gap-2">
              <Input
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Ask about your cashflow..."
                aria-label="AI Copilot Prompt"
                className="min-w-0 flex-1"
              />
              <Button
                type="button"
                size="icon"
                className="shrink-0"
                onClick={() => aiAskMutation.mutate()}
                disabled={aiAskMutation.isPending}
                aria-label="Send to AI Gateway"
              >
                {aiAskMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>
            {aiReply && (
              <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-medium">
                  <Bot className="h-3.5 w-3.5" />
                  <span>Response (HTTP {aiReply.status})</span>
                </div>
                <p className="text-muted-foreground whitespace-pre-wrap">{aiReply.text}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
