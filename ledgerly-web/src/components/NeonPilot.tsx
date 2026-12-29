import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import type { getNeonReviewClient } from "@/integrations/neon/review-client";
const workspaces = z
  .array(
    z
      .object({ id: z.string().uuid(), name: z.string().max(200), currency: z.string().max(8) })
      .strict(),
  )
  .max(100);
const digits = z.string().regex(/^\d{1,30}$/);
const summary = z
  .object({ sales_count: digits, sales_minor: digits, sales_tax_minor: digits })
  .strict();
export function NeonPilot({ client }: { client: ReturnType<typeof getNeonReviewClient> }) {
  const [rows, setRows] = useState<z.infer<typeof workspaces>>([]);
  const [selected, setSelected] = useState("");
  const [result, setResult] = useState<z.infer<typeof summary> | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  async function load(id?: string) {
    setBusy(true);
    setResult(null);
    setStatus("");
    try {
      if (id) {
        const res = await client.rpc("review_pilot_summary", { _business_id: id });
        if (res.error) throw res.error;
        setResult(summary.parse(res.data));
        setSelected(id);
      } else {
        const res = await client.rpc("review_pilot_workspaces", {});
        if (res.error) throw res.error;
        const data = workspaces.parse(res.data);
        setRows(data);
        setSelected("");
        setStatus(
          data.length ? "Choose a test workspace." : "No eligible synthetic workspaces enabled.",
        );
      }
    } catch {
      setRows([]);
      setSelected("");
      setStatus("Pilot unavailable or access denied.");
    } finally {
      setBusy(false);
    }
  }
  const money = (minor: string) => {
    const n = BigInt(minor);
    return (
      new Intl.NumberFormat("en-IN").format(n / 100n) + "." + String(n % 100n).padStart(2, "0")
    );
  };
  return (
    <section className="space-y-3 rounded-xl border p-4" aria-label="Native Neon pilot">
      <h2 className="font-semibold">Native database pilot</h2>
      <p className="text-sm">
        Only administrator-enabled synthetic workspaces. No production migration or automatic
        posting.
      </p>
      <Button variant="outline" disabled={busy} onClick={() => void load()}>
        Load pilot workspaces
      </Button>
      {rows.map((row) => (
        <Button
          key={row.id}
          variant="outline"
          className="w-full justify-start whitespace-normal h-auto min-h-10"
          disabled={busy}
          onClick={() => void load(row.id)}
        >
          {row.name}
        </Button>
      ))}
      {status && <p role="status">{status}</p>}
      {result && (
        <dl className="space-y-1 text-sm">
          <dt>Active invoices</dt>
          <dd>{result.sales_count}</dd>
          <dt>Recorded sales</dt>
          <dd>
            {rows.find((r) => r.id === selected)?.currency} {money(result.sales_minor)}
          </dd>
          <dt>Recorded sales tax</dt>
          <dd>{money(result.sales_tax_minor)}</dd>
        </dl>
      )}
    </section>
  );
}
