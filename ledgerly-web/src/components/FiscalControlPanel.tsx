import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LockKeyhole, UnlockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { getBusinessPeriodControl, changeBusinessPeriodControl } from "@/lib/finance.functions";
import { completedFiscalBoundaries, validateFiscalLockConfirmation } from "@/lib/fiscal-lock";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function FiscalControlPanel({
  businessId,
  startMonth,
}: {
  businessId: string;
  startMonth: number;
}) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["business_period_control", businessId, "history"],
    queryFn: () => getBusinessPeriodControl({ data: { business_id: businessId, history: true } }),
  });
  const [action, setAction] = useState<"lock" | "reopen" | null>(null);
  const [through, setThrough] = useState("");
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [revision, setRevision] = useState(-1);
  const [error, setError] = useState("");
  const state = query.data?.state;
  const options = completedFiscalBoundaries(startMonth, state?.closed_through ?? null);
  const mutation = useMutation({
    mutationFn: async () => {
      if (!action || revision < 0) throw new Error("Refresh the accounting period.");
      if (action === "lock" && !options.some((period) => period.to === through))
        throw new Error("Choose a completed fiscal year.");
      return changeBusinessPeriodControl({
        data: {
          business_id: businessId,
          through: action === "lock" ? through : null,
          expected_revision: revision,
          reason: validateFiscalLockConfirmation(action, confirmation, reason),
        },
      });
    },
    onSuccess: async () => {
      setAction(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["business_period_control", businessId] }),
        qc.invalidateQueries({ queryKey: ["business_reports", businessId] }),
      ]);
      toast.success("Accounting period updated.");
    },
    onError: (e) => {
      setError(e instanceof Error ? e.message : "Unable to update accounting period.");
      void query.refetch();
    },
  });
  function open(next: "lock" | "reopen") {
    if (!state) return;
    setAction(next);
    setThrough(options[0]?.to ?? "");
    setReason("");
    setConfirmation("");
    setRevision(state.revision);
    setError("");
  }
  return (
    <section className="card-elevated max-w-2xl space-y-4 p-4 sm:p-6">
      <div className="flex items-center gap-2">
        <LockKeyhole className="h-5 w-5" />
        <h2 className="section-title">Accounting period lock</h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Protect completed financial years from backdated postings, returns and changes to financial
        documents. Later payments against existing balances are allowed. Dates use UTC and the
        configured Gregorian fiscal month.
      </p>
      {query.isLoading && <p role="status">Loading accounting period…</p>}
      {query.isError && (
        <div role="alert" className="text-sm text-destructive space-y-2">
          <p>Accounting lock status is unavailable. Do not assume past periods are protected.</p>
          <Button type="button" variant="outline" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {state && !query.isError && (
        <>
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">Current posting status</p>
            <p className="font-semibold">
              {state.closed_through
                ? "Locked through " + state.closed_through + " (UTC)"
                : "All periods open"}
            </p>
          </div>
          {query.data?.canManage && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={!options.length || query.isFetching}
                onClick={() => open("lock")}
              >
                <LockKeyhole className="mr-2 h-4 w-4" />
                {state.closed_through ? "Extend lock" : "Lock completed year"}
              </Button>
              {state.closed_through && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={query.isFetching}
                  onClick={() => open("reopen")}
                >
                  <UnlockKeyhole className="mr-2 h-4 w-4" />
                  Reopen periods
                </Button>
              )}
            </div>
          )}
          <div className="space-y-2">
            <h3 className="text-sm font-medium">Recent lock history</h3>
            {!query.data?.history.length && (
              <p className="text-sm text-muted-foreground">No recorded changes.</p>
            )}
            {query.data?.history.map((event) => (
              <div key={event.id} className="rounded border p-3 text-sm">
                <p className="font-medium">
                  {event.action === "lock"
                    ? "Locked through " + event.closed_through
                    : "Reopened all periods"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(event.created_at).toLocaleString()} · revision {event.revision}
                </p>
                <p className="mt-1 break-words">{event.reason}</p>
              </div>
            ))}
          </div>
        </>
      )}
      <Dialog
        open={action !== null}
        onOpenChange={(open) => !open && !mutation.isPending && setAction(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {action === "lock" ? "Lock completed fiscal year" : "Reopen accounting periods"}
            </DialogTitle>
            <DialogDescription>
              {action === "lock"
                ? "All posting dates through the selected cutoff will be locked, including earlier years. Reversals of old documents will require review."
                : "This removes the current cutoff and permits corrections to prior periods. Record why reopening is necessary."}
            </DialogDescription>
          </DialogHeader>
          {action === "lock" && (
            <div className="space-y-1">
              <Label htmlFor="cutoff">Completed fiscal year ending</Label>
              <select
                id="cutoff"
                className="w-full rounded-md border bg-background p-2"
                value={through}
                onChange={(e) => setThrough(e.target.value)}
              >
                {options.map((p) => (
                  <option key={p.to} value={p.to}>
                    {p.from} – {p.to}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="lock-reason">Reason</Label>
            <Textarea
              id="lock-reason"
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="lock-confirm">
              Type {action === "lock" ? "LOCK" : "REOPEN"} to confirm
            </Label>
            <Input
              id="lock-confirm"
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button
            type="button"
            disabled={
              mutation.isPending ||
              (action === "lock" && !through) ||
              confirmation.trim() !== (action === "lock" ? "LOCK" : "REOPEN") ||
              reason.trim().length < 5
            }
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending
              ? "Saving…"
              : action === "lock"
                ? "Confirm lock"
                : "Confirm reopening"}
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  );
}
