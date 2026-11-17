import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, type SQL } from "drizzle-orm";
import { sequential, type Tx } from "@/db";
import { employees, leaveBalances, leaveRequests, leaveTypes, shifts, sites, users } from "@/db/schema";
import { leaveHours } from "@/lib/leave/calc";
import { DEFAULT_TZ, addDays, zonedToUtc } from "@/lib/dates";

export type LeaveStatus = (typeof leaveRequests.status.enumValues)[number];

/** Published shifts for one or more employees between two local dates (inclusive). */
export function publishedShifts(tx: Tx, employeeIds: string[], start: string, end: string) {
  if (!employeeIds.length) return Promise.resolve([]);
  return tx
    .select({ id: shifts.id, employeeId: shifts.employeeId, startsAt: shifts.startsAt, endsAt: shifts.endsAt, breakMinutes: shifts.breakMinutes })
    .from(shifts)
    .where(
      and(
        inArray(shifts.employeeId, employeeIds),
        eq(shifts.status, "published"),
        gte(shifts.startsAt, zonedToUtc(`${start} 00:00:00`, DEFAULT_TZ)!),
        lte(shifts.startsAt, zonedToUtc(`${addDays(end, 1)} 00:00:00`, DEFAULT_TZ)!),
      ),
    )
    .orderBy(asc(shifts.startsAt));
}

const requestCols = {
  id: leaveRequests.id,
  employeeId: leaveRequests.employeeId,
  leaveTypeId: leaveRequests.leaveTypeId,
  startDate: leaveRequests.startDate,
  endDate: leaveRequests.endDate,
  hours: leaveRequests.hours,
  partDay: leaveRequests.partDay,
  note: leaveRequests.note,
  status: leaveRequests.status,
  decidedAt: leaveRequests.decidedAt,
  decisionComment: leaveRequests.decisionComment,
  createdAt: leaveRequests.createdAt,
  type: leaveTypes.name,
  tracksBalance: leaveTypes.tracksBalance,
  paid: leaveTypes.paid,
};

/** L3: requests by status with each person's balance and the published shifts the leave would affect. */
export async function leaveQueue(tx: Tx, opts: { status?: LeaveStatus | "all"; siteId?: string } = {}) {
  const status = opts.status ?? "pending";
  const where: (SQL | undefined)[] = [status === "all" ? undefined : eq(leaveRequests.status, status), opts.siteId ? eq(employees.siteId, opts.siteId) : undefined];
  const [rows, counts, decider] = await sequential([
    tx
      .select({ ...requestCols, firstName: employees.firstName, lastName: employees.lastName, photoUrl: employees.photoUrl, site: sites.name })
      .from(leaveRequests)
      .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
      .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
      .leftJoin(sites, eq(sites.id, employees.siteId))
      .where(and(...where))
      .orderBy(status === "pending" ? asc(leaveRequests.startDate) : desc(leaveRequests.startDate))
      .limit(100),
    tx.select({ status: leaveRequests.status, siteId: employees.siteId }).from(leaveRequests).innerJoin(employees, eq(employees.id, leaveRequests.employeeId)),
    tx.select({ id: leaveRequests.id, name: users.name }).from(leaveRequests).innerJoin(users, eq(users.id, leaveRequests.decidedBy)).where(isNotNull(leaveRequests.decidedBy)),
  ]);
  const empIds = [...new Set(rows.map((r) => r.employeeId))];
  const [balances, shiftRows] = await sequential([
    empIds.length ? tx.select().from(leaveBalances).where(inArray(leaveBalances.employeeId, empIds)) : Promise.resolve([]),
    rows.length
      ? publishedShifts(
          tx,
          empIds,
          rows.reduce((m, r) => (r.startDate < m ? r.startDate : m), rows[0].startDate),
          rows.reduce((m, r) => (r.endDate > m ? r.endDate : m), rows[0].endDate),
        )
      : Promise.resolve([]),
  ]);
  const scoped = counts.filter((c) => !opts.siteId || c.siteId === opts.siteId);
  return {
    status,
    counts: {
      pending: scoped.filter((c) => c.status === "pending").length,
      approved: scoped.filter((c) => c.status === "approved").length,
      declined: scoped.filter((c) => c.status === "declined").length,
      all: scoped.length,
    },
    rows: rows.map((r) => {
      const balance = balances.find((b) => b.employeeId === r.employeeId && b.leaveTypeId === r.leaveTypeId);
      const impact = leaveHours({ start: r.startDate, end: r.endDate, shifts: shiftRows.filter((s) => s.employeeId === r.employeeId), tz: DEFAULT_TZ });
      return {
        ...r,
        hours: Number(r.hours),
        balance: r.tracksBalance && balance ? { hours: Number(balance.hours), source: balance.source, updatedAt: balance.updatedAt } : null,
        affectedShiftIds: impact.affectedShiftIds,
        days: impact.days.length,
        decidedBy: decider.find((d) => d.id === r.id)?.name ?? null,
      };
    }),
  };
}
export type LeaveQueue = Awaited<ReturnType<typeof leaveQueue>>;

/** L4 / R1 overlay: pending and approved leave overlapping a date range. */
export function leaveBetween(tx: Tx, start: string, end: string, opts: { siteId?: string; employeeId?: string } = {}) {
  return tx
    .select({
      id: leaveRequests.id,
      employeeId: leaveRequests.employeeId,
      startDate: leaveRequests.startDate,
      endDate: leaveRequests.endDate,
      status: leaveRequests.status,
      partDay: leaveRequests.partDay,
      hours: leaveRequests.hours,
      type: leaveTypes.name,
      firstName: employees.firstName,
      lastName: employees.lastName,
    })
    .from(leaveRequests)
    .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
    .where(
      and(
        inArray(leaveRequests.status, ["pending", "approved"]),
        lte(leaveRequests.startDate, end),
        gte(leaveRequests.endDate, start),
        opts.siteId ? eq(employees.siteId, opts.siteId) : undefined,
        opts.employeeId ? eq(leaveRequests.employeeId, opts.employeeId) : undefined,
      ),
    )
    .orderBy(asc(leaveRequests.startDate), asc(employees.firstName));
}
export type LeaveSpan = Awaited<ReturnType<typeof leaveBetween>>[number];

/** EW7 / EW8: an employee's balances, requests, the types they can request and upcoming shifts for clash warnings. */
export async function myLeave(tx: Tx, employeeId: string, today: string) {
  const [types, balances, requests, upcoming] = await sequential([
    tx.select().from(leaveTypes).where(eq(leaveTypes.active, true)).orderBy(asc(leaveTypes.sortOrder), asc(leaveTypes.name)),
    tx.select().from(leaveBalances).where(eq(leaveBalances.employeeId, employeeId)),
    tx
      .select(requestCols)
      .from(leaveRequests)
      .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
      .where(eq(leaveRequests.employeeId, employeeId))
      .orderBy(desc(leaveRequests.startDate))
      .limit(50),
    publishedShifts(tx, [employeeId], addDays(today, -14), addDays(today, 180)),
  ]);
  return {
    types,
    balances: types
      .filter((t) => t.tracksBalance)
      .map((t) => {
        const b = balances.find((x) => x.leaveTypeId === t.id);
        return { typeId: t.id, name: t.name, hours: b ? Number(b.hours) : null, source: b?.source ?? null, updatedAt: b?.updatedAt ?? null };
      }),
    requests: requests.map((r) => ({ ...r, hours: Number(r.hours) })),
    upcoming,
  };
}

/** Where a balance figure came from, in plain words. Payroll isn't connected yet, so seeded figures say so. */
export function balanceSource(source: string | null | undefined) {
  if (!source) return "Not available from payroll";
  if (source === "demo") return "Demo figure · payroll not connected";
  return `From ${source}`;
}
