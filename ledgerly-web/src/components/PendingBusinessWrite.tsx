import { Button } from "@/components/ui/button";
import type { useBusinessWrite } from "@/hooks/useBusinessWrite";
export function PendingBusinessWrite({
  queue,
  canWrite,
  onSynced,
}: {
  queue: ReturnType<typeof useBusinessWrite>;
  canWrite: boolean;
  onSynced: () => void | Promise<void>;
}) {
  if (!queue.pending && !queue.error) return null;
  return (
    <section className="rounded-xl border p-4 space-y-2" aria-label="Pending offline record">
      <p role="status">
        {queue.error ||
          "Pending confirmation: this record is saved in this tab, not confirmed in the ledger. Keep this tab open and sync after reconnecting."}
      </p>
      {queue.pending && (
        <p className="text-sm">
          {queue.pending.kind === "purchase"
            ? `${queue.pending.payload.items.length} purchase items`
            : queue.pending.kind === "sale"
              ? `${queue.pending.payload.items.length} sale items`
              : queue.pending.kind === "payment"
                ? "Party payment"
                : queue.pending.kind === "expense"
                  ? queue.pending.payload.title
                  : queue.pending.kind === "stock"
                    ? "Stock adjustment"
                    : queue.pending.kind === "transfer"
                      ? "Account transfer"
                      : "Cash entry"}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!canWrite || queue.busy || !!queue.error}
          onClick={async () => {
            try {
              if (await queue.submit()) await onSynced();
            } catch (e) {
              const { toast } = await import("sonner");
              toast.error(e instanceof Error ? e.message : "Posting not confirmed.");
            }
          }}
        >
          Sync pending record
        </Button>
        <Button variant="outline" disabled={queue.busy} onClick={queue.discard}>
          Discard pending record
        </Button>
      </div>
    </section>
  );
}
