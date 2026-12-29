import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getOutstandingAging } from "@/functions/outstanding-aging";
import {
  agingBucket,
  agingBuckets,
  agingTotals,
  bucketLabels,
  daysPastDue,
  type AgingBucket,
  type AgingDocument,
} from "@/lib/outstanding-aging";
import { exactMinor } from "@/lib/statement-share";
import { DataTable, type DataColumn, KpiCard } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { downloadCsvFile } from "@/lib/csv-export";
import { Download, Printer, RefreshCw } from "lucide-react";

function decimalMinor(value: string) {
  const n = BigInt(value);
  return `${n / 100n}.${(n % 100n).toString().padStart(2, "0")}`;
}

export function OutstandingAging({
  businessId,
  currency,
  canExport,
}: {
  businessId: string;
  currency: string;
  canExport: boolean;
}) {
  const [kind, setKind] = useState<AgingDocument["kind"]>("receivable");
  const [bucket, setBucket] = useState<AgingBucket | "all">("all");
  const [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: ["business_reports", businessId, "aging"],
    queryFn: () => getOutstandingAging({ data: { business_id: businessId } }),
    staleTime: 0,
  });
  if (query.isError)
    return (
      <div role="alert" className="rounded-xl border p-4 space-y-3">
        <h2 className="font-semibold">Unable to load outstanding balances</h2>
        <p className="text-sm text-muted-foreground">
          Check permissions and the database migration, or retry. No incomplete totals are shown.
        </p>
        <Button variant="outline" onClick={() => query.refetch()}>
          Retry
        </Button>
      </div>
    );
  if (!query.data)
    return (
      <p role="status" className="p-4 text-muted-foreground">
        Loading outstanding balances…
      </p>
    );
  const { documents, as_of: today } = query.data;
  const rows = documents.filter((d) => d.kind === kind);
  const totals = agingTotals(rows, today);
  const overdue = totals["1_30"] + totals["31_60"] + totals["61_90"] + totals["90_plus"];
  const total = Object.values(totals).reduce((sum, amount) => sum + amount, 0n);
  const fmt = (amount: bigint | string) => exactMinor(amount.toString(), currency);
  const visible = rows.filter(
    (d) =>
      (bucket === "all" || agingBucket(d.due_date, today) === bucket) &&
      (!search || `${d.number} ${d.party}`.toLowerCase().includes(search.toLowerCase())),
  );
  const columns: DataColumn<AgingDocument>[] = [
    {
      key: "number",
      header: "Document",
      sortValue: (d) => d.number,
      render: (d) => <span className="font-mono font-medium">{d.number}</span>,
    },
    {
      key: "party",
      header: kind === "receivable" ? "Customer" : "Supplier",
      sortValue: (d) => d.party,
      render: (d) => d.party,
    },
    {
      key: "due_date",
      header: "Due date",
      sortValue: (d) => d.due_date || "",
      render: (d) => d.due_date || "Not set",
    },
    {
      key: "days",
      header: "Aging",
      sortValue: (d) => daysPastDue(d.due_date, today) ?? -999999,
      render: (d) => (
        <span
          className={
            (daysPastDue(d.due_date, today) ?? 0) > 0
              ? "text-destructive font-medium"
              : "text-muted-foreground"
          }
        >
          {bucketLabels[agingBucket(d.due_date, today)]}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Outstanding",
      sortValue: (d) => d.amount_minor,
      align: "right",
      render: (d) => <span className="font-mono font-semibold">{fmt(d.amount_minor)}</span>,
    },
  ];
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Outstanding document aging</h2>
          <p className="text-xs text-muted-foreground">
            Current unpaid and partially paid invoices and bills as of {today} (Nepal time). Not
            affected by report date filters. Unallocated party payments and opening balances are
            excluded.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 no-print">
          <Button
            size="sm"
            variant="outline"
            disabled={query.isFetching}
            onClick={() => query.refetch()}
          >
            <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
          </Button>
          {canExport && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                downloadCsvFile(`${kind}-aging-${today}.csv`, [
                  ["Document", "Party", "Due date", "Aging", "Outstanding", "Currency", "As of"],
                  ...visible.map((d) => [
                    d.number,
                    d.party,
                    d.due_date || "",
                    bucketLabels[agingBucket(d.due_date, today)],
                    decimalMinor(d.amount_minor),
                    currency,
                    today,
                  ]),
                ])
              }
            >
              <Download className="mr-1.5 h-4 w-4" /> Export filtered CSV
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" /> Print current page
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 no-print">
        <Button
          variant={kind === "receivable" ? "default" : "outline"}
          onClick={() => {
            setKind("receivable");
            setBucket("all");
          }}
        >
          Receivables
        </Button>
        <Button
          variant={kind === "payable" ? "default" : "outline"}
          onClick={() => {
            setKind("payable");
            setBucket("all");
          }}
        >
          Payables
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Total outstanding" value={fmt(total)} />
        <KpiCard label="Overdue" value={fmt(overdue)} trendTone="negative" />
        <KpiCard label="Without due date" value={fmt(totals.undated)} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 no-print">
        {agingBuckets.map((b) => (
          <button
            type="button"
            key={b}
            aria-pressed={bucket === b}
            onClick={() => setBucket(bucket === b ? "all" : b)}
            className={`rounded-lg border p-3 text-left transition-colors ${bucket === b ? "border-primary bg-primary/10" : "bg-card"}`}
          >
            <div className="text-xs text-muted-foreground">{bucketLabels[b]}</div>
            <div className="mt-1 break-words font-semibold text-sm">{fmt(totals[b])}</div>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {bucket === "all" ? "All aging buckets" : bucketLabels[bucket]} · {visible.length} documents{" "}
        {bucket !== "all" && (
          <button className="underline no-print" onClick={() => setBucket("all")}>
            Clear bucket filter
          </button>
        )}
      </p>
      <DataTable
        data={visible}
        columns={columns}
        getRowKey={(d) => d.id}
        searchPlaceholder="Search document or party…"
        searchValue={search}
        onSearchChange={setSearch}
        emptyTitle="No matching outstanding documents"
        emptyDescription="Paid, returned, cancelled, and quotation documents are excluded."
        mobileCard={(d) => (
          <div className="space-y-2">
            <div className="flex justify-between gap-2">
              <div>
                <div className="font-mono font-semibold">{d.number}</div>
                <div>{d.party}</div>
              </div>
              <div className="text-right font-mono font-semibold">{fmt(d.amount_minor)}</div>
            </div>
            <p className="text-xs text-muted-foreground">
              {d.due_date || "No due date"} · {bucketLabels[agingBucket(d.due_date, today)]}
            </p>
          </div>
        )}
      />
    </section>
  );
}
