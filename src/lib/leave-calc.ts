// Pure leave maths (no database) so the rules can be unit-tested.

/** Hours a leave day is worth when the employee has no rostered shift that weekday (38-hour week / 5). */
export const STANDARD_DAY_H = 7.6;

export type LeaveShift = { id: string; startsAt: Date; endsAt: Date; breakMinutes: number };

const ymdIn = (d: Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const isWeekend = (ymd: string) => [0, 6].includes(new Date(`${ymd}T12:00:00Z`).getUTCDay());
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * How many hours a leave request takes from the balance, and which rostered shifts it affects.
 * A day is worth its rostered hours; unrostered weekdays count 7.6 h; unrostered weekends count nothing.
 * A part-day request (single day) uses the hours entered instead.
 */
export function leaveHours({ start, end, partDayHours, shifts, tz }: { start: string; end: string; partDayHours?: number | null; shifts: LeaveShift[]; tz: string }) {
  const days: { ymd: string; hours: number; rostered: boolean }[] = [];
  for (let d = start; d <= end && days.length < 366; d = addDays(d, 1)) {
    const onDay = shifts.filter((s) => ymdIn(s.startsAt, tz) === d);
    const rostered = onDay.reduce((n, s) => n + (s.endsAt.getTime() - s.startsAt.getTime()) / 3600_000 - s.breakMinutes / 60, 0);
    days.push({ ymd: d, hours: round2(onDay.length ? rostered : isWeekend(d) ? 0 : STANDARD_DAY_H), rostered: onDay.length > 0 });
  }
  const affected = shifts.filter((s) => {
    const d = ymdIn(s.startsAt, tz);
    return d >= start && d <= end;
  });
  const full = round2(days.reduce((n, d) => n + d.hours, 0));
  return {
    days,
    workingDays: days.filter((d) => d.hours > 0).length,
    hours: partDayHours != null && start === end ? round2(Math.min(partDayHours, full || STANDARD_DAY_H)) : full,
    affectedShiftIds: affected.map((s) => s.id),
  };
}

/** "10–12 Nov" / "9 Nov" / "30 Nov – 2 Dec 2026" */
export function leaveRange(start: string, end: string, withYear = false) {
  const f = (ymd: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-AU", { ...o, timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));
  const y = withYear ? ` ${end.slice(0, 4)}` : "";
  if (start === end) return `${f(start, { day: "numeric", month: "short" })}${y}`;
  if (start.slice(0, 7) === end.slice(0, 7)) return `${f(start, { day: "numeric" })}–${f(end, { day: "numeric", month: "short" })}${y}`;
  return `${f(start, { day: "numeric", month: "short" })} – ${f(end, { day: "numeric", month: "short" })}${y}`;
}
