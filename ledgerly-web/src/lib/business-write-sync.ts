import { z } from "zod";
import {
  businessExpenseInput,
  createPurchaseInput,
  createSaleInput,
  partyPaymentInput,
  stockAdjustmentInput,
  accountTransferInput,
} from "./business-schemas";

const common = { user_id: z.string().uuid(), request_id: z.string().uuid() };
export const businessWriteInput = z.discriminatedUnion("kind", [
  z
    .object({
      ...common,
      kind: z.literal("purchase"),
      payload: createPurchaseInput.omit({ billed_at: true }).strict(),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("expense"),
      payload: businessExpenseInput.omit({ occurred_at: true }).strict(),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("sale"),
      payload: createSaleInput.omit({ issued_at: true }).strict(),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("payment"),
      payload: partyPaymentInput.omit({ paid_at: true }).strict(),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("stock"),
      payload: stockAdjustmentInput.omit({ unit_cost_minor: true }).strict(),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("transfer"),
      payload: accountTransferInput.omit({ occurred_at: true }).strict(),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("cash"),
      payload: z
        .object({
          business_id: z.string().uuid(),
          account_id: z.string().uuid(),
          tx_type: z.enum(["inflow", "outflow"]),
          amount_minor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
          note: z.string().max(250).optional().nullable(),
        })
        .strict(),
    })
    .strict(),
]);
export type BusinessWrite = z.infer<typeof businessWriteInput>;
export type WriteKind = BusinessWrite["kind"];
const prefix = "ledgerly:business-write:v1:";
export function writeKey(user: string, business: string, kind: WriteKind) {
  return (
    prefix + z.string().uuid().parse(user) + ":" + z.string().uuid().parse(business) + ":" + kind
  );
}
export function readBusinessWrite(
  storage: Storage,
  user: string,
  business: string,
  kind: WriteKind,
) {
  const raw = storage.getItem(writeKey(user, business, kind));
  if (raw === null) return null;
  if (raw.length > 180000) throw new Error("Pending record is too large.");
  const parsed = businessWriteInput.parse(JSON.parse(raw));
  if (parsed.user_id !== user || parsed.payload.business_id !== business || parsed.kind !== kind)
    throw new Error("Pending record account mismatch.");
  return parsed;
}
export function storeBusinessWrite(storage: Storage, write: BusinessWrite) {
  const parsed = businessWriteInput.parse(write);
  const value = JSON.stringify(parsed);
  if (value.length > 180000) throw new Error("Pending record is too large.");
  storage.setItem(writeKey(parsed.user_id, parsed.payload.business_id, parsed.kind), value);
}
export function hasPendingBusinessWrite(storage: Storage) {
  return Array.from({ length: storage.length }, (_, i) => storage.key(i)).some((k) =>
    k?.startsWith(prefix),
  );
}
export function clearPendingBusinessWrites(storage: Storage) {
  for (const k of Array.from({ length: storage.length }, (_, i) => storage.key(i))) {
    if (k?.startsWith(prefix)) storage.removeItem(k);
  }
}
