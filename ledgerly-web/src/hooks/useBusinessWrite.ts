import { useEffect, useRef, useState } from "react";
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
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    try {
      setPending(readBusinessWrite(sessionStorage, user, business, kind));
    } catch {
      setError("Pending record storage is unreadable. Check the ledger before clearing this tab.");
    } finally {
      setReady(true);
    }
  }, [user, business, kind]);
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
        storeBusinessWrite(sessionStorage, write);
        setPending(write);
      }
      if (!write) throw new Error("No pending record.");
      if (!navigator.onLine) return null;
      const result = await syncBusinessWrite({ data: write });
      sessionStorage.removeItem(writeKey(user, business, kind));
      setPending(null);
      return result;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function discard() {
    if (
      lock.current ||
      !window.confirm("Check the posted ledger first. Discard this pending record?")
    )
      return;
    sessionStorage.removeItem(writeKey(user, business, kind));
    setPending(null);
    setError("");
  }
  return { pending, ready, error, busy, submit, discard };
}
