import { readBusinessWrite, writeKey, type BusinessWrite } from "./business-write-sync";
import { pendingPosKey, readPendingPos, storePendingPos, type PendingPos } from "./pos-sync";
import type { RecoveryKind } from "./offline-recovery";

/** Deliberate review order, not a chronological queue. Stop on the first ambiguous result. */
export const syncOrder = [
  "purchase",
  "stock",
  "sale",
  "pos",
  "expense",
  "payment",
  "cash",
  "transfer",
] as const;
type Options = {
  storage: Storage;
  user: string;
  business: string;
  allowed: readonly RecoveryKind[];
  active: () => boolean;
  online: () => boolean;
  post: (write: BusinessWrite) => Promise<{ id: string }>;
  postPos: (entry: PendingPos) => Promise<{ id: string }>;
  onConfirmed?: (kind: RecoveryKind) => void;
  expectedSlots?: ReadonlyMap<RecoveryKind, string>;
};
export function pendingWorkspaceKinds(
  storage: Storage,
  user: string,
  business: string,
  allowed: readonly RecoveryKind[],
) {
  return syncOrder.filter(
    (kind) =>
      allowed.includes(kind) &&
      (kind === "pos"
        ? readPendingPos(storage, user, business)
        : readBusinessWrite(storage, user, business, kind)) !== null,
  );
}
/** Capture exactly the records reviewed by the user before arming reconnect sync. */
export function snapshotWorkspace(
  storage: Storage,
  user: string,
  business: string,
  allowed: readonly RecoveryKind[],
) {
  return new Map(
    pendingWorkspaceKinds(storage, user, business, allowed).map((kind) => [
      kind,
      storage.getItem(
        kind === "pos" ? pendingPosKey(user, business) : writeKey(user, business, kind),
      )!,
    ]),
  );
}
/** Server checks live identity, role, stock, accounting period and idempotency identity on every request. */
export async function syncWorkspace(options: Options) {
  const { storage, user, business, allowed, active, online, post, postPos, onConfirmed } = options;
  const kinds = pendingWorkspaceKinds(storage, user, business, allowed);
  if (
    options.expectedSlots &&
    (kinds.length !== options.expectedSlots.size ||
      kinds.some(
        (kind) =>
          storage.getItem(
            kind === "pos" ? pendingPosKey(user, business) : writeKey(user, business, kind),
          ) !== options.expectedSlots!.get(kind),
      ))
  )
    throw new Error("Pending records changed; review again.");
  let confirmed = 0;
  for (const kind of kinds) {
    if (!active() || !online()) break;
    const key = kind === "pos" ? pendingPosKey(user, business) : writeKey(user, business, kind);
    const original = storage.getItem(key);
    if (original === null) continue;
    if (options.expectedSlots && original !== options.expectedSlots.get(kind))
      return { confirmed, blocked: kind };
    let expected = original;
    try {
      let result;
      if (kind === "pos") {
        const pending = readPendingPos(storage, user, business);
        if (!pending) continue;
        const attempted = { ...pending, attempted: true };
        storePendingPos(storage, attempted);
        expected = storage.getItem(key)!;
        result = await postPos(attempted);
      } else {
        const pending = readBusinessWrite(storage, user, business, kind);
        if (!pending) continue;
        result = await post(pending);
      }
      if (!result || typeof result.id !== "string" || !result.id)
        throw new Error("Posting not confirmed");
      // An old in-flight request must not mutate storage after a scope change.
      // Keep its idempotency key for explicit retry/reconciliation.
      if (!active()) return { confirmed, blocked: kind };
      // Do not erase a new record, changed slot, or record cleared by sign-out.
      if (storage.getItem(key) === expected) storage.removeItem(key);
      confirmed++;
      onConfirmed?.(kind);
    } catch {
      return { confirmed, blocked: kind };
    }
  }
  return { confirmed, blocked: null };
}
