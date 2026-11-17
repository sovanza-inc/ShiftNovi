// Pure timesheet maths (no database) so the rules can be unit-tested. The rules come from S7 (tenants.timesheet_rules).
import type { TimesheetRules } from "@/db/schema";
import { DEFAULT_TIMESHEET_RULES } from "./settings";

export type TsPunch = {
  id: string;
  punchedAt: Date;
  type: string;
  verifyMode: string | null;
  source: string;
  withinGeofence: boolean | null;
  reviewedAt: Date | null;
  voidedAt: Date | null;
};
export type TsShift = { startsAt: Date; endsAt: Date; breakMinutes: number };

export type TsException =
  | { kind: "missing_out"; day: string; punchId: string }
  | { kind: "missing_in"; day: string; punchId: string }
  | { kind: "weak_verification"; punchIds: string[] }
  | { kind: "outside_site"; punchIds: string[] };

export type TsDay = {
  ymd: string;
  rostered: number;
  rosteredBreakMin: number;
  worked: number;
  breakMin: number;
  autoBreak: boolean;
  ordinary: number;
  overtime: number;
  missingOut: boolean;
  inProgress: boolean;
};

const ymdIn = (d: Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
const hrs = (a: Date, b: Date) => Math.max(0, (b.getTime() - a.getTime()) / 3600_000);
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * One employee's hours for a pay period.
 * Pairs clock-in with the next clock-out, subtracts punched breaks (or the rostered break when none was punched),
 * then splits each day into ordinary hours (up to the rostered hours, or 7.6 h unrostered) and overtime.
 */
export function calcTimesheet({ punches, shifts, today, tz, rules = DEFAULT_TIMESHEET_RULES }: { punches: TsPunch[]; shifts: TsShift[]; today: string; tz: string; rules?: TimesheetRules }) {
  // Punch times are rounded to the nearest N minutes for the calculation only; the evidence keeps the real time.
  const step = rules.roundingMin * 60_000;
  const live = punches
    .filter((p) => !p.voidedAt)
    .map((p) => (step ? { ...p, punchedAt: new Date(Math.round(p.punchedAt.getTime() / step) * step) } : p))
    .sort((a, b) => a.punchedAt.getTime() - b.punchedAt.getTime());
  const days = new Map<string, TsDay>();
  const day = (ymd: string) => {
    let d = days.get(ymd);
    if (!d) days.set(ymd, (d = { ymd, rostered: 0, rosteredBreakMin: 0, worked: 0, breakMin: 0, autoBreak: false, ordinary: 0, overtime: 0, missingOut: false, inProgress: false }));
    return d;
  };
  const exceptions: TsException[] = [];

  // Early arrivals count from the rostered start.
  const startOf = (p: TsPunch) => {
    const s = shifts.find((x) => x.startsAt > p.punchedAt && x.startsAt.getTime() - p.punchedAt.getTime() <= rules.earlyStartMin * 60_000);
    return s ? s.startsAt : p.punchedAt;
  };

  for (const s of shifts) {
    const d = day(ymdIn(s.startsAt, tz));
    d.rostered += hrs(s.startsAt, s.endsAt) - s.breakMinutes / 60;
    d.rosteredBreakMin += s.breakMinutes;
  }

  let open: TsPunch | null = null;
  let breakFrom: Date | null = null;
  const closeOpen = (end: Date | null) => {
    if (!open) return;
    const d = day(ymdIn(open.punchedAt, tz));
    if (end) d.worked += hrs(startOf(open), end);
    else if (d.ymd >= today) d.inProgress = true;
    else {
      d.missingOut = true;
      exceptions.push({ kind: "missing_out", day: d.ymd, punchId: open.id });
    }
    open = null;
    breakFrom = null;
  };
  for (const p of live) {
    if (p.type === "in" || p.type === "ot_in") {
      closeOpen(null);
      open = p;
    } else if (p.type === "out" || p.type === "ot_out") {
      if (open) closeOpen(p.punchedAt);
      else exceptions.push({ kind: "missing_in", day: ymdIn(p.punchedAt, tz), punchId: p.id });
    } else if (p.type === "break_start" && open) breakFrom = p.punchedAt;
    else if (p.type === "break_end" && open && breakFrom) {
      day(ymdIn(open.punchedAt, tz)).breakMin += hrs(breakFrom, p.punchedAt) * 60;
      breakFrom = null;
    }
  }
  closeOpen(null);

  for (const d of days.values()) {
    if (d.breakMin === 0 && d.rosteredBreakMin > 0 && d.worked > rules.autoBreakAfterH) {
      d.breakMin = d.rosteredBreakMin;
      d.autoBreak = true;
    }
    d.worked = round2(Math.max(0, d.worked - d.breakMin / 60));
    d.rostered = round2(d.rostered);
    d.ordinary = round2(Math.min(d.worked, d.rostered || rules.dailyOrdinaryH));
    if (d.worked - d.ordinary < rules.minOvertimeMin / 60) d.worked = d.ordinary;
    d.overtime = round2(d.worked - d.ordinary);
  }

  const weak = live.filter((p) => !p.reviewedAt && p.source === "terminal" && (p.verifyMode === "card" || p.verifyMode === "password"));
  if (weak.length) exceptions.push({ kind: "weak_verification", punchIds: weak.map((p) => p.id) });
  const outside = live.filter((p) => !p.reviewedAt && (p.source === "mobile" || p.source === "web") && p.withinGeofence === false);
  if (outside.length) exceptions.push({ kind: "outside_site", punchIds: outside.map((p) => p.id) });

  const list = [...days.values()].sort((a, b) => a.ymd.localeCompare(b.ymd));
  const sum = (k: "rostered" | "worked" | "ordinary" | "overtime") => round2(list.reduce((n, d) => n + d[k], 0));
  const worked = sum("worked");
  const rostered = sum("rostered");
  // While the period is running, compare against the shifts that should have happened by now.
  const rosteredToDate = round2(list.filter((d) => d.ymd < today || d.worked > 0 || d.inProgress).reduce((n, d) => n + d.rostered, 0));
  return {
    days: list,
    shifts: shifts.length,
    rostered,
    worked,
    ordinary: sum("ordinary"),
    overtime: sum("overtime"),
    rosteredToDate,
    variance: round2(worked - rosteredToDate),
    exceptions,
    inProgress: list.some((d) => d.inProgress),
  };
}
export type TimesheetCalc = ReturnType<typeof calcTimesheet>;
