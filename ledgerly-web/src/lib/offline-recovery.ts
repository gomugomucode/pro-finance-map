import { z } from "zod";
import { pendingPosKey, readPendingPos, posSyncInput } from "./pos-sync";
import { writeKey, readBusinessWrite, businessWriteInput } from "./business-write-sync";

export type RecoveryKind =
  "pos" | "purchase" | "expense" | "sale" | "payment" | "stock" | "transfer" | "cash";
const pos = posSyncInput
  .extend({ queued_at: z.string().datetime(), attempted: z.boolean() })
  .strict();
const payload = z
  .object({
    user: z.string().uuid(),
    business: z.string().uuid(),
    pos: pos.nullable(),
    purchase: businessWriteInput.nullable(),
    expense: businessWriteInput.nullable(),
    sale: businessWriteInput.nullable().default(null),
    payment: businessWriteInput.nullable().default(null),
    stock: businessWriteInput.nullable().default(null),
    transfer: businessWriteInput.nullable().default(null),
    cash: businessWriteInput.nullable().default(null),
  })
  .strict();
type Payload = z.infer<typeof payload>;
const envelope = z
  .object({
    v: z.literal(1),
    salt: z.string().length(24),
    iv: z.string().length(16),
    cipher: z.string().max(2200000),
  })
  .strict();
const enc = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
function b64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
function bytes(s: string) {
  return Uint8Array.from(atob(s), (n) => n.charCodeAt(0));
}
async function key(pass: string, salt: Uint8Array<ArrayBuffer>) {
  if (pass.length < 12 || pass.length > 256)
    throw new Error("Use a recovery passphrase of 12–256 characters.");
  const material = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
function validate(
  value: unknown,
  user: string,
  business: string,
  allowed: readonly RecoveryKind[],
): Payload {
  const p = payload.parse(value);
  if (p.user !== user || p.business !== business)
    throw new Error("Recovery file belongs to a different account or business.");
  if (p.pos && (p.pos.user_id !== user || p.pos.business_id !== business))
    throw new Error("Invalid pending sale scope.");
  for (const kind of [
    "purchase",
    "expense",
    "sale",
    "payment",
    "stock",
    "transfer",
    "cash",
  ] as const) {
    const w = p[kind];
    if (w && (w.kind !== kind || w.user_id !== user || w.payload.business_id !== business))
      throw new Error("Invalid pending write scope.");
  }
  for (const kind of [
    "pos",
    "purchase",
    "expense",
    "sale",
    "payment",
    "stock",
    "transfer",
    "cash",
  ] as const)
    if (p[kind] && !allowed.includes(kind))
      throw new Error("Current role cannot access a record in this recovery file.");
  if (
    !p.pos &&
    !p.purchase &&
    !p.expense &&
    !p.sale &&
    !p.payment &&
    !p.stock &&
    !p.transfer &&
    !p.cash
  )
    throw new Error("No pending records to recover.");
  return p;
}
export async function exportRecovery(
  storage: Storage,
  user: string,
  business: string,
  allowed: readonly RecoveryKind[],
  pass: string,
) {
  const p = validate(
    {
      user,
      business,
      pos: readPendingPos(storage, user, business),
      purchase: readBusinessWrite(storage, user, business, "purchase"),
      expense: readBusinessWrite(storage, user, business, "expense"),
      sale: readBusinessWrite(storage, user, business, "sale"),
      payment: readBusinessWrite(storage, user, business, "payment"),
      stock: readBusinessWrite(storage, user, business, "stock"),
      transfer: readBusinessWrite(storage, user, business, "transfer"),
      cash: readBusinessWrite(storage, user, business, "cash"),
    },
    user,
    business,
    allowed,
  );
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode("khataflow-pending-v1") },
    await key(pass, salt),
    enc.encode(JSON.stringify(p)),
  );
  const result = JSON.stringify({
    v: 1,
    salt: b64(salt),
    iv: b64(iv),
    cipher: b64(new Uint8Array(ciphertext)),
  });
  if (result.length > 2200000) throw new Error("Recovery file is too large.");
  return result;
}
export async function decryptRecovery(
  raw: string,
  user: string,
  business: string,
  allowed: readonly RecoveryKind[],
  pass: string,
) {
  if (raw.length > 2300000) throw new Error("Recovery file is too large.");
  const e = envelope.parse(JSON.parse(raw));
  const salt = bytes(e.salt),
    iv = bytes(e.iv);
  if (salt.length !== 16 || iv.length !== 12) throw new Error("Invalid recovery file.");
  const clear = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode("khataflow-pending-v1") },
    await key(pass, salt),
    bytes(e.cipher),
  );
  return validate(JSON.parse(decoder.decode(clear)), user, business, allowed);
}
/** Validate again at write time, never overwrite a pending or ambiguous slot, no server call. */
export function restoreRecovery(
  storage: Storage,
  data: unknown,
  user: string,
  business: string,
  allowed: readonly RecoveryKind[],
) {
  const p = validate(data, user, business, allowed);
  const entries: [string, unknown][] = [
    [pendingPosKey(user, business), p.pos],
    [writeKey(user, business, "purchase"), p.purchase],
    [writeKey(user, business, "expense"), p.expense],
    [writeKey(user, business, "sale"), p.sale],
    [writeKey(user, business, "payment"), p.payment],
    [writeKey(user, business, "stock"), p.stock],
    [writeKey(user, business, "transfer"), p.transfer],
    [writeKey(user, business, "cash"), p.cash],
  ];
  const writes = entries
    .filter(([, v]) => v !== null)
    .map(([k, v]) => [k, JSON.stringify(v)] as const);
  for (const [k, v] of writes)
    if (storage.getItem(k) !== null || v.length > 180000)
      throw new Error("Existing pending record or oversized data; nothing restored.");
  const written: string[] = [];
  try {
    for (const [k, v] of writes) {
      storage.setItem(k, v);
      written.push(k);
    }
  } catch (e) {
    for (const k of written) storage.removeItem(k);
    throw e;
  }
  return written.length;
}
