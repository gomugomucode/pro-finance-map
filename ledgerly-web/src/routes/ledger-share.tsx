import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  exactMinor,
  shareToken,
  statementSnapshot,
  type StatementSnapshot,
} from "@/lib/statement-share";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/ledger-share")({
  head: () => ({
    meta: [
      { title: "Shared statement | Ledgerly" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: SharedStatement,
});

function SharedStatement() {
  const [state, setState] = useState<StatementSnapshot | "loading" | "unavailable">("loading");
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      setState("loading");
      const token = shareToken.safeParse(window.location.hash.slice(1));
      if (!token.success) {
        setState("unavailable");
        return;
      }
      try {
        const response = await fetch("/api/ledger-share", {
          method: "POST",
          credentials: "omit",
          cache: "no-store",
          referrerPolicy: "no-referrer",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: token.data }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Unavailable");
        const snapshot = statementSnapshot.parse(await response.json());
        if (!controller.signal.aborted) setState(snapshot);
      } catch {
        if (!controller.signal.aborted) setState("unavailable");
      }
    };
    void load();
    const onHash = () => {
      window.location.reload();
    };
    window.addEventListener("hashchange", onHash);
    return () => {
      controller.abort();
      window.removeEventListener("hashchange", onHash);
    };
  }, []);
  if (typeof state === "string")
    return (
      <main className="mx-auto max-w-xl p-8">
        <h1 className="text-xl font-semibold">Shared statement</h1>
        <p role="status" className="mt-4 text-muted-foreground">
          {state === "loading"
            ? "Loading statement…"
            : "This link is invalid, expired, revoked, or temporarily unavailable. Ask the business owner for a new link."}
        </p>
      </main>
    );
  const amount = (value: string) => exactMinor(value, state.currency);
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
        <div>
          <p className="text-sm text-muted-foreground">{state.business}</p>
          <h1 className="text-2xl font-semibold">Statement for {state.party}</h1>
          <p className="text-xs text-muted-foreground">
            Snapshot generated {new Date(state.generated_at).toLocaleString()}
          </p>
        </div>
        <Button className="no-print" variant="outline" onClick={() => window.print()}>
          Print statement
        </Button>
      </header>
      <div className="rounded-xl border bg-card p-4">
        <p className="text-xs text-muted-foreground">Closing balance (business perspective)</p>
        <p className="text-2xl font-semibold">{amount(state.balance_minor)}</p>
        <p className="text-sm">
          {BigInt(state.balance_minor) > 0n
            ? "Receivable — party owes business"
            : BigInt(state.balance_minor) < 0n
              ? "Payable — business owes party"
              : "Settled"}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="p-2">Date (UTC)</th>
              <th className="p-2">Entry</th>
              <th className="p-2 text-right">Debit (+)</th>
              <th className="p-2 text-right">Credit (−)</th>
            </tr>
          </thead>
          <tbody>
            {state.entries.map((entry, i) => (
              <tr className="border-b" key={i}>
                <td className="p-2 whitespace-nowrap">{entry.date.slice(0, 10)}</td>
                <td className="p-2 capitalize">{entry.type.replaceAll("_", " ")}</td>
                <td className="p-2 text-right whitespace-nowrap">{amount(entry.debit_minor)}</td>
                <td className="p-2 text-right whitespace-nowrap">{amount(entry.credit_minor)}</td>
              </tr>
            ))}
            {!state.entries.length && (
              <tr>
                <td colSpan={4} className="p-4 text-center">
                  No ledger entries.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        This is a historical snapshot, not a live balance. Contact the business to verify subsequent
        transactions.
      </p>
    </main>
  );
}
