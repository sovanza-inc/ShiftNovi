// Display formatting. Everything shows in the workspace time zone (Australia/Sydney for now).
import { DEFAULT_TZ } from "./dates";

const at = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-AU", o);

export function fmtTime(d: Date | null | undefined, tz = DEFAULT_TZ) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-AU", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(d);
}

export function fmtDate(d: Date, tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(d);
}

/** "08:00" (24-hour), also valid as an <input type="time"> value. */
export function fmtHm(d: Date, tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(d);
}

/** "Mon, 3 Nov" for a calendar date. */
export const fmtDay = (ymd: string) => fmt({ weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(at(ymd));
/** "3 Nov" for a calendar date. */
export const fmtDayMonth = (ymd: string) => fmt({ day: "numeric", month: "short", timeZone: "UTC" }).format(at(ymd));
/** "Mon, 3 Nov" for an instant. */
export const fmtDayOf = (d: Date, tz = DEFAULT_TZ) => fmt({ weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(d);
/** "3 Nov" for an instant. */
export const fmtShortDate = (d: Date, tz = DEFAULT_TZ) => fmt({ day: "numeric", month: "short", timeZone: tz }).format(d);
/** "3 Nov 2026" for an instant. */
export const fmtLongDate = (d: Date, tz = DEFAULT_TZ) => fmt({ day: "numeric", month: "short", year: "numeric", timeZone: tz }).format(d);
/** "3 Nov, 07:00" for an instant. */
export const fmtDateTime = (d: Date, tz = DEFAULT_TZ) => fmt({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(d);

export function fmtAgo(d: Date | null | undefined) {
  if (!d) return "never";
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

export const verifyLabel: Record<string, string> = {
  face: "Face",
  fingerprint: "Fingerprint",
  card: "Card",
  password: "Password",
  palm: "Palm",
  other: "Other",
};

/** Card and password don't prove who punched, so they are flagged as weak verification. */
export const weakVerify = new Set(["card", "password"]);

export const punchTypeLabel: Record<string, string> = {
  in: "Clock in",
  out: "Clock out",
  break_start: "Break start",
  break_end: "Break end",
  ot_in: "Overtime in",
  ot_out: "Overtime out",
};
