import { z } from "zod";

const acknowledgement = z.object({ id: z.string().uuid() });

/** Only delete the exact record that was sent, after a valid server acknowledgement.
 * A logout, restore, or another writer may have changed the slot during the request.
 */
export function acknowledgePending(storage: Storage, key: string, sent: string, result: unknown) {
  const parsed = acknowledgement.safeParse(result);
  if (!parsed.success) throw new Error("Posting not confirmed. Keep the pending record.");
  if (storage.getItem(key) !== sent)
    throw new Error("Pending record changed during sync. Check the posted ledger before retrying.");
  storage.removeItem(key);
  return parsed.data;
}
