import { z } from "zod";

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const calendarDate = z.string().refine(isCalendarDate, "Use a valid calendar date");
export const agingSnapshot = z.object({
  as_of: calendarDate,
  documents: z
    .array(
      z.object({
        kind: z.enum(["receivable", "payable"]),
        id: z.string().uuid(),
        number: z.string(),
        party: z.string(),
        due_date: calendarDate.nullable(),
        amount_minor: z.string().regex(/^[1-9]\d{0,18}$/),
      }),
    )
    .max(5000),
});
export type AgingSnapshot = z.infer<typeof agingSnapshot>;
export type AgingDocument = AgingSnapshot["documents"][number];
export const agingBuckets = ["not_due", "1_30", "31_60", "61_90", "90_plus", "undated"] as const;
export type AgingBucket = (typeof agingBuckets)[number];
export const bucketLabels: Record<AgingBucket, string> = {
  not_due: "Not overdue",
  "1_30": "1–30 days",
  "31_60": "31–60 days",
  "61_90": "61–90 days",
  "90_plus": "91+ days",
  undated: "No due date",
};

export function nepalToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kathmandu",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function daysPastDue(due: string | null, today: string): number | null {
  if (!due || !isCalendarDate(due) || !isCalendarDate(today)) return null;
  return (Date.parse(today + "T00:00:00Z") - Date.parse(due + "T00:00:00Z")) / 86400000;
}
export function agingBucket(due: string | null, today: string): AgingBucket {
  const days = daysPastDue(due, today);
  if (days === null) return "undated";
  if (days <= 0) return "not_due";
  if (days <= 30) return "1_30";
  if (days <= 60) return "31_60";
  if (days <= 90) return "61_90";
  return "90_plus";
}
export function isOverdue(
  doc: {
    status: string;
    due_date?: string | null;
    due_minor: number;
    sale_type?: string;
    purchase_type?: string;
  },
  today: string,
): boolean {
  return (
    ["unpaid", "partial"].includes(doc.status) &&
    doc.due_minor > 0 &&
    (!doc.sale_type || doc.sale_type === "invoice") &&
    (!doc.purchase_type || doc.purchase_type === "bill") &&
    (daysPastDue(doc.due_date ?? null, today) ?? 0) > 0
  );
}
export function agingTotals(documents: AgingDocument[], today: string) {
  const totals = Object.fromEntries(agingBuckets.map((b) => [b, 0n])) as Record<
    AgingBucket,
    bigint
  >;
  for (const doc of documents) totals[agingBucket(doc.due_date, today)] += BigInt(doc.amount_minor);
  return totals;
}
