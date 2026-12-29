import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { pendingWorkspaceKinds, syncWorkspace, snapshotWorkspace } from "@/lib/workspace-sync";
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
  const [online, setOnline] = useState(true);
  const [armed, setArmed] = useState(false);
  const planned = useRef<ReadonlyMap<RecoveryKind, string> | null>(null);
  const generation = useRef(0);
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
    generation.current++;
    mounted.current = true;
    setArmed(false);
    setStatus("");
    refresh();
    setOnline(navigator.onLine);
    const disconnected = () => setOnline(false);
    const reconnected = () => {
      setOnline(true);
      const expected = planned.current;
      planned.current = null;
      setArmed(false);
      if (expected) void sync(expected);
    };
    window.addEventListener("offline", disconnected);
    window.addEventListener("online", reconnected);
    return () => {
      generation.current++;
      planned.current = null;
      window.removeEventListener("offline", disconnected);
      window.removeEventListener("online", reconnected);
      mounted.current = false;
    };
  }, [user, business, allowed.join(",")]);
  async function sync(expectedSlots?: ReadonlyMap<RecoveryKind, string>) {
    if (
      lock.current ||
      !navigator.onLine ||
      (!expectedSlots &&
        !window.confirm(
          "Post pending records in the displayed order? Posting uses the current server accounting date and current permissions.",
        ))
    )
      return;
    const currentGeneration = generation.current;
    const isCurrent = () => mounted.current && generation.current === currentGeneration;
    lock.current = true;
    setBusy(true);
    setStatus("");
    try {
      const result = await syncWorkspace({
        storage: sessionStorage,
        expectedSlots,
        user,
        business,
        allowed,
        active: isCurrent,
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
      if (isCurrent()) {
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
      if (isCurrent()) setStatus("Pending records could not be read. Nothing further was posted.");
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function arm() {
    if (armed) {
      planned.current = null;
      setArmed(false);
      setStatus("Reconnect sync cancelled.");
      return;
    }
    try {
      const snapshot = snapshotWorkspace(sessionStorage, user, business, allowed);
      if (!snapshot.size || navigator.onLine) return;
      if (
        !window.confirm(
          "Automatically post exactly these pending records once the connection returns, while this workspace stays open? Server posting date and permissions will be rechecked.",
        )
      )
        return;
      planned.current = snapshot;
      setArmed(true);
      setStatus("Reconnect sync armed for reviewed records only. Keep this page open.");
    } catch {
      setStatus("Could not review pending records.");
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
        <Button
          size="sm"
          disabled={busy || !kinds.length || !online || armed}
          onClick={() => void sync()}
        >
          Sync pending records
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={refresh}>
          Refresh pending list
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || (!armed && (online || !kinds.length))}
          onClick={arm}
        >
          {armed ? "Cancel reconnect sync" : "Sync once when online"}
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
