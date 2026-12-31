import { z } from "zod";
import {
  decryptRecovery,
  exportRecovery,
  restoreRecovery,
  type RecoveryKind,
} from "./offline-recovery";

const dbName = "khataflow-encrypted-recovery";
const storeName = "checkpoints";
const uuid = z.string().uuid();
export function deviceScope(user: string, business: string) {
  return uuid.parse(user) + ":" + uuid.parse(business);
}
export interface CheckpointStore {
  read(key: string): Promise<string | null>;
  compareAndSet(key: string, expected: string | null, value: string | null): Promise<boolean>;
}

async function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => reject(new Error("Encrypted device storage unavailable."));
    request.onblocked = () => reject(new Error("Close other KhataFlow tabs and retry."));
    request.onsuccess = () => resolve(request.result);
  });
}

/** Only encrypted envelopes go into IndexedDB. CAS is in a single transaction. */
export const indexedCheckpointStore: CheckpointStore = {
  async read(key) {
    const db = await openDb();
    try {
      return await new Promise<string | null>((resolve, reject) => {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).get(key);
        tx.oncomplete = () => {
          try {
            resolve(req.result === undefined ? null : z.string().max(2300000).parse(req.result));
          } catch {
            reject(new Error("Invalid device checkpoint."));
          }
        };
        tx.onabort = tx.onerror = () => reject(new Error("Cannot read device checkpoint."));
      });
    } finally {
      db.close();
    }
  },
  async compareAndSet(key, expected, value) {
    const db = await openDb();
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction(storeName, "readwrite");
        const store = tx.objectStore(storeName);
        const req = store.get(key);
        let matched = false;
        req.onsuccess = () => {
          if ((req.result ?? null) !== expected) return;
          matched = true;
          if (value === null) store.delete(key);
          else store.put(value, key);
        };
        tx.oncomplete = () => resolve(matched);
        tx.onabort = tx.onerror = () => reject(new Error("Cannot save device checkpoint."));
      });
    } finally {
      db.close();
    }
  },
};

export async function saveIndexedCheckpoint(
  store: CheckpointStore,
  session: Storage,
  user: string,
  business: string,
  allowed: readonly RecoveryKind[],
  pass: string,
  replace: boolean,
  active = () => true,
) {
  const key = deviceScope(user, business);
  const before = await store.read(key);
  if (before !== null && !replace) throw new Error("A device checkpoint already exists.");
  const value = await exportRecovery(session, user, business, allowed, pass);
  if (!active() || !(await store.compareAndSet(key, before, value)))
    throw new Error("Workspace or checkpoint changed; review again.");
}

export async function restoreIndexedCheckpoint(
  store: CheckpointStore,
  session: Storage,
  user: string,
  business: string,
  allowed: readonly RecoveryKind[],
  pass: string,
  active = () => true,
) {
  const key = deviceScope(user, business);
  const value = await store.read(key);
  if (!value) throw new Error("No device checkpoint.");
  const data = await decryptRecovery(value, user, business, allowed, pass);
  if ((await store.read(key)) !== value || !active())
    throw new Error("Workspace or checkpoint changed.");
  return restoreRecovery(session, data, user, business, allowed);
}
export async function removeIndexedCheckpoint(
  store: CheckpointStore,
  user: string,
  business: string,
) {
  const key = deviceScope(user, business);
  const before = await store.read(key);
  if (!(await store.compareAndSet(key, before, null)))
    throw new Error("Checkpoint changed; review again.");
}
