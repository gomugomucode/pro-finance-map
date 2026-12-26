import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { Platform } from "react-native";
import { supabase } from "./supabase";

export interface QueueItem {
  id: string;
  table: "accounts" | "transactions";
  action: "INSERT" | "UPDATE" | "DELETE";
  payload: any;
  timestamp: number;
}

// The old unscoped key is intentionally left untouched. It cannot be safely
// attributed to a user and must not be replayed under the current session.
const OFFLINE_QUEUE_KEY = "ledgerly_offline_queue_v2";
let pending: Promise<unknown> = Promise.resolve();
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const next = pending.then(task, task);
  pending = next.catch(() => undefined);
  return next;
}
async function currentUserId(): Promise<string | null> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.user.id ?? null;
}
async function readQueue(uid: string): Promise<QueueItem[]> {
  const key = `${OFFLINE_QUEUE_KEY}.${uid}`;
  const raw = Platform.OS === "web" ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Invalid offline queue; records retained.");
  return parsed;
}
async function writeQueue(uid: string, queue: QueueItem[]): Promise<void> {
  const key = `${OFFLINE_QUEUE_KEY}.${uid}`;
  if (Platform.OS === "web") localStorage.setItem(key, JSON.stringify(queue));
  else await SecureStore.setItemAsync(key, JSON.stringify(queue));
}
export async function getOfflineQueue(): Promise<QueueItem[]> {
  return serialized(async () => {
    const uid = await currentUserId();
    return uid ? readQueue(uid) : [];
  });
}
export async function saveOfflineQueue(queue: QueueItem[]): Promise<void> {
  return serialized(async () => {
    const uid = await currentUserId();
    if (!uid) throw new Error("Sign in to save offline changes.");
    await writeQueue(uid, queue);
  });
}
export function newMutationId(): string { return Crypto.randomUUID(); }
export async function queueOfflineMutation(
  table: QueueItem["table"],
  action: QueueItem["action"],
  payload: any,
): Promise<void> {
  return serialized(async () => {
    const uid = await currentUserId();
    if (!uid || (payload.user_id && payload.user_id !== uid)) throw new Error("Offline session changed.");
    const queue = await readQueue(uid);
    const id = payload.id || newMutationId();
    queue.push({ id, table, action, payload: { ...payload, id, user_id: uid }, timestamp: Date.now() });
    await writeQueue(uid, queue);
  });
}

export async function processOfflineSyncQueue(): Promise<{ synced: number; failed: number }> {
  return serialized(async () => {
    const uid = await currentUserId();
    if (!uid) return { synced: 0, failed: 0 };
    const queue = await readQueue(uid);
    let synced = 0;
    // Preserve FIFO ordering. A dependent mutation must not jump over a failure.
    for (const item of queue) {
      if (await currentUserId() !== uid) break;
      if (!["accounts", "transactions"].includes(item.table) || item.payload.user_id !== uid) break;
      try {
        if (item.action === "INSERT") {
          const { error } = await supabase.from(item.table).upsert(item.payload, { onConflict: "id", ignoreDuplicates: true });
          if (error) throw error;
        } else if (item.action === "UPDATE") {
          const { id, user_id: _user, ...patch } = item.payload;
          const { error } = await supabase.from(item.table).update(patch).eq("id", id).eq("user_id", uid);
          if (error) throw error;
        } else if (item.action === "DELETE") {
          const { error } = await supabase.from(item.table).delete().eq("id", item.payload.id).eq("user_id", uid);
          if (error) throw error;
        } else break;
        synced++;
        await writeQueue(uid, queue.slice(synced));
      } catch {
        break;
      }
    }
    return { synced, failed: queue.length - synced };
  });
}
