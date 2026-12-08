// Public holidays (lead spec D3 §6: national, state and regional calendars linked to the site). Pure.
// Holidays are entered by an admin; no official data source is connected yet. "Suggest national holidays" only fills in
// the dates every state observes, which still need checking for substitute days and local variations.

export const STATES = {
  ACT: "Australian Capital Territory",
  NSW: "New South Wales",
  NT: "Northern Territory",
  QLD: "Queensland",
  SA: "South Australia",
  TAS: "Tasmania",
  VIC: "Victoria",
  WA: "Western Australia",
} as const;
export type State = keyof typeof STATES;
/** Where a holiday applies: everywhere, or one state or territory. */
export const REGIONS: Record<string, string> = { national: "National (all sites)", ...STATES };
export const isRegion = (v: string) => v in REGIONS;
export const isState = (v: string): v is State => v in STATES;

export type Holiday = { date: string; name: string; region: string };

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Easter Sunday (anonymous Gregorian algorithm). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(year, month, day);
}

/**
 * The holidays observed in every state and territory on their calendar date: New Year's Day, Australia Day, Good Friday,
 * Easter Monday, Anzac Day, Christmas Day and Boxing Day. Substitute days for dates on a weekend differ by state and are
 * not added, so an admin still has to review the list.
 */
export function nationalHolidays(year: number): Holiday[] {
  const easter = easterSunday(year);
  return [
    { date: ymd(utc(year, 1, 1)), name: "New Year's Day" },
    { date: ymd(utc(year, 1, 26)), name: "Australia Day" },
    { date: ymd(addDays(easter, -2)), name: "Good Friday" },
    { date: ymd(addDays(easter, 1)), name: "Easter Monday" },
    { date: ymd(utc(year, 4, 25)), name: "Anzac Day" },
    { date: ymd(utc(year, 12, 25)), name: "Christmas Day" },
    { date: ymd(utc(year, 12, 26)), name: "Boxing Day" },
  ]
    .map((h) => ({ ...h, region: "national" }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Whether a holiday applies to a site with this region (a site with no region only gets national holidays). */
export const appliesTo = (h: Pick<Holiday, "region">, siteRegion: string | null) => h.region === "national" || (siteRegion !== null && h.region === siteRegion);

/** The holidays on a day for a site, national first. */
export function holidaysOn<T extends Holiday>(list: T[], day: string, siteRegion: string | null): T[] {
  return list.filter((h) => h.date === day && appliesTo(h, siteRegion)).sort((a, b) => (a.region === "national" ? -1 : 0) - (b.region === "national" ? -1 : 0));
}

const isYmd = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && ymd(new Date(`${v}T00:00:00Z`)) === v;

/** Check an admin's entry. Returns a message, or null when it's fine. */
export function holidayError(h: { date: string; name: string; region: string }): string | null {
  if (!isYmd(h.date)) return "Enter a valid date.";
  if (h.name.trim().length < 2 || h.name.trim().length > 80) return "Use 2 to 80 characters for the name.";
  if (!isRegion(h.region)) return "Choose where it applies.";
  return null;
}
