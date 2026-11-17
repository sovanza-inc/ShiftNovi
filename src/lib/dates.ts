// Calendar-date maths and time-zone conversion. Pure functions, safe on the server and in the browser.
// Dates without a time are "YYYY-MM-DD" strings in the workspace time zone.

export const DEFAULT_TZ = "Australia/Sydney";

/** The calendar date ("YYYY-MM-DD") of an instant in a time zone. */
export function ymdIn(d: Date, tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
}

export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday of the week containing `ymd`. */
export function mondayOf(ymd: string) {
  return addDays(ymd, -((new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7));
}

export const isWeekend = (ymd: string) => [0, 6].includes(new Date(`${ymd}T12:00:00Z`).getUTCDay());

/** Midnight today in the given timezone, as a UTC instant. */
export function startOfToday(tz = DEFAULT_TZ) {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const offsetMin = tzOffsetMinutes(now, tz);
  return new Date(Date.parse(`${parts}T00:00:00Z`) - offsetMin * 60000);
}

export function tzOffsetMinutes(at: Date, tz: string) {
  const local = new Date(at.toLocaleString("en-US", { timeZone: tz }));
  const utc = new Date(at.toLocaleString("en-US", { timeZone: "UTC" }));
  return Math.round((local.getTime() - utc.getTime()) / 60000);
}

/** Interpret "YYYY-MM-DD HH:MM:SS" as wall-clock time in tz and return the UTC instant. */
export function zonedToUtc(local: string, tz: string) {
  const asUtc = Date.parse(local.replace(" ", "T") + "Z");
  if (Number.isNaN(asUtc)) return null;
  // Two passes so times either side of a daylight-saving change land on the right offset.
  let utc = asUtc - tzOffsetMinutes(new Date(asUtc), tz) * 60000;
  utc = asUtc - tzOffsetMinutes(new Date(utc), tz) * 60000;
  return new Date(utc);
}
