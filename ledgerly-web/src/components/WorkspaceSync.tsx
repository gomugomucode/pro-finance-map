import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { pendingWorkspaceKinds, syncWorkspace } from "@/lib/workspace-sync";
import { syncBusinessWrite, syncPosSale } from "@/lib/finance.functions";
import type { RecoveryKind } from "@/lib/offline-recovery";

export function WorkspaceSync({
  user,
  business,
  allowed,
  onSynced,
}: {
  user: string;
  business: string;
  allowed: RecoveryKind[];
  onSynced: () => void;
}) {
  const [kinds, setKinds] = useState<RecoveryKind[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  const lock = useRef(false);
  const query = useQueryClient();
  function refresh() {
    try {
      setKinds(pendingWorkspaceKinds(sessionStorage, user, business, allowed));
    } catch {
      setStatus("Pending storage is invalid. Review recovery before posting.");
    }
  }
  useEffect(() => {
    mounted.current = true;
    refresh();
    return () => {
      mounted.current = false;
    };
  }, [user, business, allowed.join(",")]);
  async function sync() {
    if (
      lock.current ||
      !navigator.onLine ||
      !window.confirm(
        "Post pending records in the displayed order? Posting uses the current server accounting date and current permissions.",
      )
    )
      return;
    lock.current = true;
    setBusy(true);
    setStatus("");
    try {
      const result = await syncWorkspace({
        storage: sessionStorage,
        user,
        business,
        allowed,
        active: () => mounted.current,
        online: () => navigator.onLine,
        post: (write) => syncBusinessWrite({ data: write }),
        postPos: (entry) =>
          syncPosSale({
            data: {
              business_id: entry.business_id,
              user_id: entry.user_id,
              request_id: entry.request_id,
              payload: entry.payload,
            },
          }),
      });
      if (mounted.current) {
        setStatus(
          result.blocked
            ? `${result.confirmed} confirmed. Stopped at ${result.blocked}; review the record in its module before retrying.`
            : `${result.confirmed} confirmed. Any remaining records are still pending.`,
        );
        refresh();
        onSynced();
        void query.invalidateQueries({ predicate: (q) => q.queryKey.includes(business) });
      }
    } catch {
      if (mounted.current)
        setStatus("Pending records could not be read. Nothing further was posted.");
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <section
      aria-label="Workspace offline sync"
      className="mx-4 mt-4 rounded-lg border p-3 no-print space-y-2"
    >
      <h2 className="text-sm font-medium">Workspace offline sync</h2>
      <p className="text-sm text-muted-foreground">
        {kinds.length ? kinds.join(" → ") : "No permitted pending records in this tab."} Review
        records individually if their posting order matters.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || !kinds.length} onClick={() => void sync()}>
          Sync pending records
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={refresh}>
          Refresh pending list
        </Button>
      </div>
      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
    </section>
  );
}
