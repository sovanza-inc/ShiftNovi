// Effective-dated pay rates (lead spec, Pay Conditions: future-dated increases, retained history, flag retrospective
// changes). Pure: the rate on a day, validation of an effective date, and which pay periods a past-dated change touches.

export type RateChange = { effectiveFrom: string; hourlyRate: number };
/** The first row of a history: the rate before any scheduled change, valid from the beginning of time. */
export const BASELINE_DATE = "1900-01-01";

const isYmd = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

/** The rate in force on a day: the latest change on or before it. Null when none applies. */
export function rateOn(changes: RateChange[], day: string): number | null {
  let best: RateChange | null = null;
  for (const c of changes) if (c.effectiveFrom <= day && (!best || c.effectiveFrom > best.effectiveFrom)) best = c;
  return best ? best.hourlyRate : null;
}

export const MAX_FUTURE_DAYS = 730;
export const MAX_PAST_DAYS = 1095;

export function validateEffective(date: string, today: string): string | null {
  if (!isYmd(date)) return "Enter a valid effective date.";
  if (date > addDays(today, MAX_FUTURE_DAYS)) return "The effective date is more than two years away.";
  if (date < addDays(today, -MAX_PAST_DAYS)) return "The effective date is more than three years ago.";
  return null;
}

export type RateStatus = "past" | "current" | "scheduled";
/** Each change labelled as past, the one in force today, or scheduled for later. Newest first. */
export function describeChanges(changes: RateChange[], today: string): (RateChange & { status: RateStatus })[] {
  const sorted = [...changes].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  const current = sorted.find((c) => c.effectiveFrom <= today);
  return sorted.map((c) => ({ ...c, status: c.effectiveFrom > today ? "scheduled" : c === current ? "current" : "past" }));
}

/** Start dates of the pay periods (of `days` length, anchored at `anchor`) that overlap [from, to]. */
export function periodsBetween(anchor: string, days: number, from: string, to: string): string[] {
  if (days < 1 || to < from) return [];
  const offset = Math.floor((Date.parse(`${from}T00:00:00Z`) - Date.parse(`${anchor}T00:00:00Z`)) / 86400_000);
  const out: string[] = [];
  for (let s = addDays(anchor, Math.floor(offset / days) * days); s <= to && out.length < 200; s = addDays(s, days)) out.push(s);
  return out;
}

/**
 * Whether a change dated before today touches pay that is already approved or exported: those timesheets and exports
 * need a review. Returns the period starts affected on each side.
 */
export function retrospectiveImpact(p: {
  effectiveFrom: string;
  today: string;
  anchor: string;
  days: number;
  approvedPeriods: string[];
  exportedPeriods: string[];
}) {
  if (p.effectiveFrom >= p.today) return { approved: [] as string[], exported: [] as string[] };
  const touched = new Set(periodsBetween(p.anchor, p.days, p.effectiveFrom, p.today));
  return { approved: p.approvedPeriods.filter((s) => touched.has(s)), exported: p.exportedPeriods.filter((s) => touched.has(s)) };
}
