import { calendarDate, nepalToday } from "./outstanding-aging";

export const bsMonths = [
  "Baisakh",
  "Jestha",
  "Asar",
  "Shrawan",
  "Bhadra",
  "Ashwin",
  "Kartik",
  "Mangsir",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
] as const;
// Cross-checked published civil calendar tables for 2082 and 2083 only.
// Sources and limitations are documented in phase-12-rollout.md.
const years: Record<number, { start: string; days: readonly number[] }> = {
  2082: { start: "2025-04-14", days: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30] },
  2083: { start: "2026-04-14", days: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30] },
};
const dayMs = 86400000;
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);
const millis = (s: string) => Date.parse(s + "T00:00:00Z");
const pad = (n: number) => String(n).padStart(2, "0");
function yearData(year: number) {
  if (!Object.hasOwn(years, year))
    throw new Error("BS calendar data is available only for 2082–2083.");
  return years[year];
}
export function bsToAd(value: string) {
  const normalized = value.replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d)));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) throw new Error("Enter BS date as YYYY-MM-DD.");
  const [year, month, day] = normalized.split("-").map(Number);
  const data = yearData(year);
  if (month < 1 || month > 12 || day < 1 || day > data.days[month - 1])
    throw new Error("Invalid BS calendar date.");
  return iso(
    millis(data.start) +
      (data.days.slice(0, month - 1).reduce((a, b) => a + b, 0) + day - 1) * dayMs,
  );
}
export function adToBs(value: string) {
  calendarDate.parse(value);
  for (const [key, data] of Object.entries(years)) {
    let offset = (millis(value) - millis(data.start)) / dayMs;
    if (offset < 0 || offset >= data.days.reduce((a, b) => a + b, 0)) continue;
    for (let m = 0; m < 12; m++) {
      if (offset < data.days[m]) return `${key}-${pad(m + 1)}-${pad(offset + 1)}`;
      offset -= data.days[m];
    }
  }
  throw new Error("Date outside published BS calendar range (2082–2083).");
}
export function bsFiscalToDate(now = new Date(), previous = false) {
  const today = nepalToday(now);
  const [year, month] = adToBs(today).split("-").map(Number);
  const fiscal = year - (month < 4 ? 1 : 0);
  const from = bsToAd(`${fiscal - (previous ? 1 : 0)}-04-01`);
  const to = previous ? iso(millis(bsToAd(`${fiscal}-04-01`)) - dayMs) : today;
  return {
    from,
    to,
    label: `${fiscal - (previous ? 1 : 0)}/${String(fiscal + (previous ? 0 : 1)).slice(-2)} BS`,
  };
}
export function bsDateLabel(ad: string) {
  if (!ad) return "";
  try {
    return adToBs(ad) + " BS";
  } catch {
    return "Outside supported BS calendar";
  }
}
