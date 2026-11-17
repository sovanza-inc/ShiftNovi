import "server-only";
import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { sequential, type Tx } from "@/db";
import { employees, shiftClaims, shifts, sites, teams } from "@/db/schema";
import { DEFAULT_TZ, zonedToUtc } from "./format";
import { leaveBetween } from "./leave";

const DAY = 86400_000;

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
export const shiftHours = (s: { startsAt: Date; endsAt: Date; breakMinutes: number }) => (s.endsAt.getTime() - s.startsAt.getTime()) / 3600_000 - s.breakMinutes / 60;

/** Local wall-clock "HH:MM" on a date in a site's timezone -> UTC instant. Overnight shifts roll to the next day. */
export function shiftTimes(day: string, start: string, end: string, tz: string) {
  const startsAt = zonedToUtc(`${day} ${start}:00`, tz);
  let endsAt = zonedToUtc(`${day} ${end}:00`, tz);
  if (!startsAt || !endsAt) return null;
  if (endsAt <= startsAt) endsAt = zonedToUtc(`${addDays(day, 1)} ${end}:00`, tz)!;
  return { startsAt, endsAt };
}

/** Everything the weekly roster grid needs (R1). */
export async function rosterWeek(tx: Tx, weekStart: string, siteId?: string) {
  const from = zonedToUtc(`${weekStart} 00:00:00`, DEFAULT_TZ)!;
  const to = new Date(from.getTime() + 7 * DAY);
  const [siteRows, teamRows, staff, weekShifts, leave] = await sequential([
    tx.select().from(sites).orderBy(asc(sites.name)),
    tx.select().from(teams).orderBy(asc(teams.name)),
    tx
      .select()
      .from(employees)
      .where(and(eq(employees.status, "active"), siteId ? eq(employees.siteId, siteId) : undefined))
      .orderBy(asc(employees.firstName), asc(employees.lastName)),
    tx
      .select()
      .from(shifts)
      .where(and(gte(shifts.startsAt, from), lt(shifts.startsAt, to), siteId ? eq(shifts.siteId, siteId) : undefined))
      .orderBy(asc(shifts.startsAt)),
    leaveBetween(tx, weekStart, addDays(weekStart, 6), { siteId }),
  ]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const openIds = weekShifts.filter((s) => !s.employeeId).map((s) => s.id);
  // Pending claims from staff on this week's open shifts (EW5), approved from the shift drawer.
  const claims = openIds.length
    ? await tx
        .select({ id: shiftClaims.id, shiftId: shiftClaims.shiftId, employeeId: shiftClaims.employeeId, createdAt: shiftClaims.createdAt, firstName: employees.firstName, lastName: employees.lastName, photoUrl: employees.photoUrl })
        .from(shiftClaims)
        .innerJoin(employees, eq(employees.id, shiftClaims.employeeId))
        .where(and(inArray(shiftClaims.shiftId, openIds), eq(shiftClaims.status, "pending")))
        .orderBy(asc(shiftClaims.createdAt))
    : [];
  const assigned = weekShifts.filter((s) => s.employeeId);
  const open = weekShifts.filter((s) => !s.employeeId);
  const rostered = assigned.reduce((n, s) => n + shiftHours(s), 0);
  const visibleSites = siteId ? siteRows.filter((s) => s.id === siteId) : siteRows;
  // Site budgets are per pay period (fortnight); a week is half of that.
  const weeklyBudget = visibleSites.reduce((n, s) => n + (s.budgetHours ?? 0), 0) / 2;

  return {
    days,
    sites: siteRows,
    teams: teamRows,
    staff,
    shifts: weekShifts,
    leave,
    claims,
    open,
    rostered,
    weeklyBudget,
    peopleRostered: new Set(assigned.map((s) => s.employeeId)).size,
    drafts: weekShifts.filter((s) => s.status === "draft").length,
    coverage: days.map((d) => open.filter((s) => ymdIn(s.startsAt) === d).length),
  };
}
export type RosterWeek = Awaited<ReturnType<typeof rosterWeek>>;
