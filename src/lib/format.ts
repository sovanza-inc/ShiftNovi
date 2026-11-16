export const DEFAULT_TZ = "Australia/Sydney";

export function fmtTime(d: Date | null | undefined, tz = DEFAULT_TZ) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-AU", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(d);
}

export function fmtDate(d: Date, tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(d);
}

export function fmtAgo(d: Date | null | undefined) {
  if (!d) return "never";
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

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
