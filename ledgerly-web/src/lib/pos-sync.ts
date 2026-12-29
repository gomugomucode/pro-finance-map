import { z } from "zod";
import { calendarDate } from "./outstanding-aging";

const uuid = z.string().uuid();
const minor = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const posSyncPayload = z
  .object({
    party_id: uuid.nullable(),
    account_id: uuid.nullable(),
    paid_minor: minor,
    payment_method: z.enum(["cash", "bank_transfer", "qr_wallet", "credit"]),
    due_date: calendarDate.nullable(),
    items: z
      .array(
        z
          .object({
            product_id: uuid,
            item_name: z.string().min(1).max(120),
            quantity: z
              .number()
              .min(0.001)
              .max(1_000_000)
              .refine((n) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6),
            unit_price_minor: minor,
            discount_minor: z.literal(0),
            tax_rate_bps: z.number().int().min(0).max(10000),
          })
          .strict(),
      )
      .min(1)
      .max(250),
  })
  .strict();
export const posSyncInput = z
  .object({
    business_id: uuid,
    user_id: uuid,
    request_id: uuid,
    payload: posSyncPayload,
  })
  .strict();

const pendingSchema = posSyncInput
  .extend({
    queued_at: z.string().datetime(),
    attempted: z.boolean(),
  })
  .strict();
export type PendingPos = z.infer<typeof pendingSchema>;
const prefix = "ledgerly:pos-sync:v1:";
export function pendingPosKey(user: string, business: string) {
  return prefix + uuid.parse(user) + ":" + uuid.parse(business);
}

export function readPendingPos(
  storage: Storage,
  user: string,
  business: string,
): PendingPos | null {
  const raw = storage.getItem(pendingPosKey(user, business));
  if (raw === null) return null;
  if (raw.length > 180_000) throw new Error("Pending sale is invalid.");
  const pending = pendingSchema.parse(JSON.parse(raw));
  if (pending.user_id !== user || pending.business_id !== business)
    throw new Error("Pending sale account mismatch.");
  return pending;
}

export function storePendingPos(storage: Storage, pending: PendingPos) {
  const parsed = pendingSchema.parse(pending);
  const value = JSON.stringify(parsed);
  if (value.length > 180_000) throw new Error("Pending sale is too large.");
  storage.setItem(pendingPosKey(parsed.user_id, parsed.business_id), value);
}

export function removePendingPos(storage: Storage, user: string, business: string) {
  storage.removeItem(pendingPosKey(user, business));
}
export function hasPendingPos(storage: Storage) {
  return Array.from({ length: storage.length }, (_, i) => storage.key(i)).some((k) =>
    k?.startsWith(prefix),
  );
}
export function clearPendingPos(storage: Storage) {
  for (const k of Array.from({ length: storage.length }, (_, i) => storage.key(i))) {
    if (k?.startsWith(prefix)) storage.removeItem(k);
  }
}
