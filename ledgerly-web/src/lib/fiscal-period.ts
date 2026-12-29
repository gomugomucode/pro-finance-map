/** Gregorian date ranges in UTC for the business's configured start month.
 * This is a report filter, not a statutory Nepali-calendar period or ledger lock.
 */
export function fiscalPeriod(startMonth: number, now = new Date(), offset = 0) {
  if (!Number.isInteger(startMonth) || startMonth < 1 || startMonth > 12)
    throw new Error("Invalid fiscal start month.");
  if (!Number.isInteger(offset) || offset < -20 || offset > 0 || !Number.isFinite(now.getTime()))
    throw new Error("Invalid fiscal period.");
  const year = now.getUTCFullYear() - (now.getUTCMonth() + 1 < startMonth ? 1 : 0) + offset;
  const start = new Date(Date.UTC(year, startMonth - 1, 1));
  const end = new Date(Date.UTC(year + 1, startMonth - 1, 0));
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}
