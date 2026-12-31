import { useEffect, useRef, useState } from "react";
import { acknowledgePending } from "@/lib/pending-ack";
import { syncBusinessWrite } from "@/lib/finance.functions";
import {
  businessWriteInput,
  readBusinessWrite,
  storeBusinessWrite,
  writeKey,
  type BusinessWrite,
  type WriteKind,
} from "@/lib/business-write-sync";

export function useBusinessWrite(user: string, business: string, kind: WriteKind) {
  const [pending, setPending] = useState<BusinessWrite | null>(null);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const scope = writeKey(user, business, kind);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const ready = loadedScope === scope;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    setPending(null);
    setError("");
    try {
      setPending(readBusinessWrite(sessionStorage, user, business, kind));
    } catch {
      setError("Pending record storage is unreadable. Check the ledger before clearing this tab.");
    } finally {
      setLoadedScope(scope);
    }
  }, [user, business, kind, scope]);
  async function submit(payload?: unknown) {
    if (!ready || error || lock.current) throw new Error("Pending record storage is unavailable.");
    lock.current = true;
    setBusy(true);
    try {
      let write = readBusinessWrite(sessionStorage, user, business, kind);
      if (payload !== undefined) {
        if (write) throw new Error("Sync the existing pending record first.");
        write = businessWriteInput.parse({
          user_id: user,
          request_id: crypto.randomUUID(),
          kind,
          payload,
        });
        if (write.payload.business_id !== business)
          throw new Error("Pending record account mismatch.");
        storeBusinessWrite(sessionStorage, write);
        setPending(write);
      }
      if (!write) throw new Error("No pending record.");
      if (!navigator.onLine) return null;
      const sent = sessionStorage.getItem(scope);
      if (sent === null) throw new Error("Pending record disappeared.");
      const result = await syncBusinessWrite({ data: write });
      if (activeScope.current !== scope)
        throw new Error("Business changed during sync. Check the posted ledger.");
      acknowledgePending(sessionStorage, scope, sent, result);
      setPending(null);
      return result;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function discard() {
    if (
      !ready ||
      lock.current ||
      !window.confirm("Check the posted ledger first. Discard this pending record?")
    )
      return;
    sessionStorage.removeItem(writeKey(user, business, kind));
    setPending(null);
    setError("");
  }
  return {
    pending: ready ? pending : null,
    ready,
    error: ready ? error : "",
    busy,
    submit,
    discard,
  };
}
