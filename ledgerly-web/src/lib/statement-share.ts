import { z } from "zod";

export const shareToken = z.string().regex(/^[0-9a-f]{64}$/);
const minor = z.string().regex(/^-?\d{1,19}$/);
export const statementSnapshot = z.object({
  business: z.string(),
  party: z.string(),
  currency: z.string(),
  generated_at: z.string().datetime({ offset: true }),
  balance_minor: minor,
  entries: z
    .array(
      z.object({
        date: z.string().datetime({ offset: true }),
        type: z.enum([
          "opening",
          "sale",
          "sale_return",
          "purchase",
          "purchase_return",
          "payment_in",
          "payment_out",
          "adjustment",
        ]),
        debit_minor: minor,
        credit_minor: minor,
      }),
    )
    .max(500),
});
export type StatementSnapshot = z.infer<typeof statementSnapshot>;

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export async function createShareToken() {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const hash = hex(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))),
  );
  return { token, hash };
}

export function exactMinor(value: string, currency: string): string {
  const n = BigInt(value);
  const abs = n < 0n ? -n : n;
  return `${n < 0n ? "-" : ""}${currency} ${(abs / 100n).toLocaleString("en-IN")}.${(abs % 100n).toString().padStart(2, "0")}`;
}
