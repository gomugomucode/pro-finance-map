import { fiscalPeriod } from "./fiscal-period";

export type FiscalLockState = {
  business_id: string;
  closed_through: string | null;
  revision: number;
  updated_at: string;
};
export type FiscalLockEvent = {
  id: string;
  revision: number;
  action: "lock" | "reopen";
  previous_through: string | null;
  closed_through: string | null;
  reason: string;
  created_at: string;
};

export function completedFiscalBoundaries(
  startMonth: number,
  closedThrough: string | null,
  now = new Date(),
) {
  return Array.from({ length: 10 }, (_, i) => fiscalPeriod(startMonth, now, -i - 1)).filter(
    ({ to }) => !closedThrough || to > closedThrough,
  );
}

export function validateFiscalLockConfirmation(
  action: "lock" | "reopen",
  confirmation: string,
  reason: string,
) {
  const expected = action === "lock" ? "LOCK" : "REOPEN";
  if (confirmation.trim() !== expected) throw new Error("Enter " + expected + " to confirm.");
  const trimmed = reason.trim();
  if (trimmed.length < 5 || trimmed.length > 500)
    throw new Error("Enter a reason between 5 and 500 characters.");
  return trimmed;
}
