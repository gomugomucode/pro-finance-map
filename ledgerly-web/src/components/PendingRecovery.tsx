import {
  deviceScope,
  indexedCheckpointStore,
  saveIndexedCheckpoint,
  restoreIndexedCheckpoint,
  removeIndexedCheckpoint,
} from "@/lib/indexed-recovery";
import {
  saveDeviceCheckpoint,
  restoreDeviceCheckpoint,
  removeDeviceCheckpoint,
  hasDeviceCheckpoint,
} from "@/lib/device-recovery";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  decryptRecovery,
  exportRecovery,
  restoreRecovery,
  type RecoveryKind,
} from "@/lib/offline-recovery";

export function PendingRecovery({
  user,
  business,
  allowed,
  onRestored,
}: {
  user: string;
  business: string;
  allowed: RecoveryKind[];
  onRestored: () => void;
}) {
  const [pass, setPass] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkpoint, setCheckpoint] = useState(false);
  const [deviceReady, setDeviceReady] = useState(false);
  const mounted = useRef(true);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    mounted.current = true;
    setDeviceReady(false);
    setCheckpoint(false);
    let current = true;
    async function inspect() {
      try {
        const legacy = hasDeviceCheckpoint(localStorage, user, business);
        const indexed = await indexedCheckpointStore.read(deviceScope(user, business));
        if (!current) return;
        if (legacy && indexed)
          throw new Error(
            "Two checkpoints exist. Export pending records before resolving storage.",
          );
        setCheckpoint(legacy || indexed !== null);
        setDeviceReady(true);
      } catch {
        if (current)
          setStatus(
            "Device storage unavailable or conflicting; encrypted file recovery is still available.",
          );
      }
    }
    void inspect();
    return () => {
      current = false;
      mounted.current = false;
    };
  }, [user, business]);
  async function run(mode: "export" | "restore" | "save-device" | "restore-device") {
    if (busy) return;
    setBusy(true);
    setStatus("");
    try {
      if (mode === "export") {
        const body = await exportRecovery(sessionStorage, user, business, allowed, pass);
        if (!mounted.current) return;
        const url = URL.createObjectURL(new Blob([body], { type: "application/json" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = "khataflow-pending-encrypted.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setStatus("Encrypted recovery download requested. Keep the passphrase separately.");
      } else if (mode === "save-device") {
        if (
          checkpoint &&
          !window.confirm("Replace the existing encrypted checkpoint? Check its records first.")
        )
          return;
        if (hasDeviceCheckpoint(localStorage, user, business)) {
          if (await indexedCheckpointStore.read(deviceScope(user, business)))
            throw new Error("Conflicting device checkpoints.");
          await saveDeviceCheckpoint(
            sessionStorage,
            localStorage,
            user,
            business,
            allowed,
            pass,
            checkpoint,
            () => mounted.current,
          );
        } else {
          await saveIndexedCheckpoint(
            indexedCheckpointStore,
            sessionStorage,
            user,
            business,
            allowed,
            pass,
            checkpoint,
            () => mounted.current,
          );
        }
        if (mounted.current) {
          setCheckpoint(true);
          setStatus("Encrypted checkpoint saved on this device. Keep the passphrase separately.");
        }
      } else if (mode === "restore-device") {
        const legacy = hasDeviceCheckpoint(localStorage, user, business);
        if (legacy && (await indexedCheckpointStore.read(deviceScope(user, business))))
          throw new Error("Conflicting device checkpoints.");
        const count = legacy
          ? await restoreDeviceCheckpoint(
              sessionStorage,
              localStorage,
              user,
              business,
              allowed,
              pass,
              () => mounted.current,
            )
          : await restoreIndexedCheckpoint(
              indexedCheckpointStore,
              sessionStorage,
              user,
              business,
              allowed,
              pass,
              () => mounted.current,
            );
        if (mounted.current) {
          setStatus(`${count} pending records restored, not posted. Review and sync them.`);
          onRestored();
        }
      } else {
        if (!file || file.size > 2300000) throw new Error("Choose a valid recovery file.");
        const data = await decryptRecovery(await file.text(), user, business, allowed, pass);
        if (!mounted.current) return;
        const count = restoreRecovery(sessionStorage, data, user, business, allowed);
        setStatus(
          `${count} pending record(s) restored, not posted. Review and sync in the relevant module or workspace sync.`,
        );
        onRestored();
      }
    } catch (e) {
      if (mounted.current)
        setStatus(
          e instanceof Error && e.name !== "OperationError"
            ? e.message
            : "Recovery failed. Check file and passphrase.",
        );
    } finally {
      if (mounted.current) {
        setPass("");
        setBusy(false);
        setFile(null);
        if (input.current) input.current.value = "";
      }
    }
  }
  return (
    <details className="mx-4 mt-4 rounded-lg border p-3 no-print">
      <summary className="cursor-pointer text-sm font-medium">Offline record recovery</summary>
      <div className="mt-3 space-y-3 max-w-lg">
        <p className="text-sm text-muted-foreground">
          Export pending records before closing this tab. Restore only to the same account and
          business. Files are encrypted with your passphrase; no record is posted automatically.
        </p>
        <label className="text-sm block">
          Recovery passphrase
          <Input
            type="password"
            autoComplete="new-password"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            minLength={12}
            maxLength={256}
          />
        </label>
        <Button
          disabled={busy || pass.length < 12}
          variant="outline"
          onClick={() => void run("export")}
        >
          Download encrypted pending records
        </Button>
        <p className="text-sm text-muted-foreground">
          On a trusted device, save an encrypted checkpoint between sessions. It is not updated
          automatically and persists after sign-out; remove it after reconciliation.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy || !deviceReady || pass.length < 12}
            onClick={() => void run("save-device")}
          >
            {checkpoint ? "Replace device checkpoint" : "Save device checkpoint"}
          </Button>
          <Button
            variant="outline"
            disabled={busy || !deviceReady || !checkpoint || pass.length < 12}
            onClick={() => void run("restore-device")}
          >
            Restore device checkpoint
          </Button>
          <Button
            variant="outline"
            disabled={busy || !deviceReady || !checkpoint}
            onClick={async () => {
              if (
                window.confirm(
                  "Remove encrypted device checkpoint? This does not change the ledger.",
                )
              ) {
                try {
                  const legacy = hasDeviceCheckpoint(localStorage, user, business);
                  if (legacy && (await indexedCheckpointStore.read(deviceScope(user, business))))
                    throw new Error("Conflicting device checkpoints.");
                  if (legacy) removeDeviceCheckpoint(localStorage, user, business);
                  else await removeIndexedCheckpoint(indexedCheckpointStore, user, business);
                  if (!mounted.current) return;
                  setCheckpoint(false);
                  setStatus("Checkpoint removed.");
                } catch {
                  setStatus("Could not remove checkpoint.");
                }
              }
            }}
          >
            Remove checkpoint
          </Button>
        </div>
        <label className="text-sm block">
          Encrypted recovery file
          <Input
            ref={input}
            type="file"
            accept=".json,application/json"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <Button disabled={busy || !file || pass.length < 12} onClick={() => void run("restore")}>
          Restore pending records
        </Button>
        {status && (
          <p className="text-sm" role="status">
            {status}
          </p>
        )}
      </div>
    </details>
  );
}
