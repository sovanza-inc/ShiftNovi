import "server-only";
import { and, asc, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { sequential, type Tx } from "@/db";
import { auditLog, devices, employees, payPeriodLocks, punches, shifts, sites, tenants, timesheetApprovals, users } from "@/db/schema";
import { leaveBetween } from "@/lib/leave";
import { timesheetRules } from "@/lib/settings";
import { calcTimesheet, type TimesheetCalc } from "@/lib/timesheets/calc";
import { type PayPeriod, payPeriodAt } from "@/lib/attendance/workforce";
import { DEFAULT_TZ, addDays, ymdIn, zonedToUtc } from "@/lib/dates";
import { applyDueRates } from "@/lib/people/rates-db";

export type TimesheetStatus = "locked" | "approved" | "exceptions" | "needs_review" | "in_progress";

/** Audit entries for one employee's timesheet share this id, so the detail page can show its history. */
export const timesheetKey = (employeeId: string, periodStart: string) => `${employeeId}:${periodStart}`;

/** Resolve `?period=YYYY-MM-DD` to a pay period. Defaults to the last finished period while it is still unlocked. */
async function resolvePeriod(tx: Tx, tenantId: string, param: string | undefined, now: Date) {
  const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId));
  const current = payPeriodAt(tenant.payPeriodStart, tenant.payPeriodDays, now, DEFAULT_TZ);
  const at = (ymd: string) => payPeriodAt(tenant.payPeriodStart, tenant.payPeriodDays, zonedToUtc(`${ymd} 12:00:00`, DEFAULT_TZ)!, DEFAULT_TZ);
  const first = tenant.payPeriodStart;
  let period: PayPeriod;
  if (param && /^\d{4}-\d{2}-\d{2}$/.test(param) && param >= first && param <= current.startYmd) period = at(param);
  else {
    const prevYmd = addDays(current.startYmd, -tenant.payPeriodDays);
    const prevLocked = prevYmd >= first ? await tx.select({ id: payPeriodLocks.id }).from(payPeriodLocks).where(eq(payPeriodLocks.periodStart, prevYmd)) : [{ id: "" }];
    period = prevLocked.length ? current : at(prevYmd);
  }
  return {
    tenant,
    period,
    ended: now >= period.end,
    prev: period.startYmd > first ? addDays(period.startYmd, -tenant.payPeriodDays) : null,
    next: period.startYmd < current.startYmd ? addDays(period.startYmd, tenant.payPeriodDays) : null,
  };
}

const punchCols = {
  id: punches.id,
  employeeId: punches.employeeId,
  deviceId: punches.deviceId,
  punchedAt: punches.punchedAt,
  type: punches.type,
  verifyMode: punches.verifyMode,
  source: punches.source,
  withinGeofence: punches.withinGeofence,
  reviewedAt: punches.reviewedAt,
  voidedAt: punches.voidedAt,
  replacedById: punches.replacedById,
  reason: punches.reason,
  editedBy: punches.editedBy,
  createdAt: punches.createdAt,
};

function statusOf(calc: TimesheetCalc, opts: { locked: boolean; approval: { approvedAt: Date } | undefined; ended: boolean; changedSinceApproval: boolean }): TimesheetStatus {
  if (opts.locked) return "locked";
  if (opts.approval && !opts.changedSinceApproval) return "approved";
  if (calc.exceptions.length) return "exceptions";
  return opts.ended ? "needs_review" : "in_progress";
}

/** Punches that count for a period: in a locked period, anything uploaded after the lock is shown but not counted. */
function countable<T extends { createdAt: Date }>(rows: T[], lockedAt: Date | null) {
  return lockedAt ? rows.filter((p) => p.createdAt <= lockedAt) : rows;
}

/** T2: every employee with rostered or worked time in the pay period. */
export async function periodTimesheets(tx: Tx, tenantId: string, opts: { period?: string; siteId?: string; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  await applyDueRates(tx, ymdIn(now));
  const { tenant, period, ended, prev, next } = await resolvePeriod(tx, tenantId, opts.period, now);
  const rules = timesheetRules(tenant.timesheetRules);
  const [siteRows, staff, punchRows, shiftRows, approvals, [lock]] = await sequential([
    tx.select({ id: sites.id, name: sites.name }).from(sites).orderBy(asc(sites.name)),
    tx.select().from(employees).orderBy(asc(employees.firstName), asc(employees.lastName)),
    tx
      .select(punchCols)
      .from(punches)
      .where(and(gte(punches.punchedAt, period.start), lt(punches.punchedAt, period.end))),
    tx
      .select()
      .from(shifts)
      .where(and(gte(shifts.startsAt, period.start), lt(shifts.startsAt, period.end), eq(shifts.status, "published"))),
    tx.select().from(timesheetApprovals).where(eq(timesheetApprovals.periodStart, period.startYmd)),
    tx.select({ lockedAt: payPeriodLocks.lockedAt, by: users.name }).from(payPeriodLocks).leftJoin(users, eq(users.id, payPeriodLocks.lockedBy)).where(eq(payPeriodLocks.periodStart, period.startYmd)),
  ]);
  const today = ymdIn(now);
  const siteName = new Map(siteRows.map((s) => [s.id, s.name]));
  const rows = staff
    .filter((e) => !opts.siteId || e.siteId === opts.siteId)
    .map((e) => {
      const mine = countable(
        punchRows.filter((p) => p.employeeId === e.id),
        lock?.lockedAt ?? null,
      );
      const calc = calcTimesheet({ punches: mine, shifts: shiftRows.filter((s) => s.employeeId === e.id), today, tz: DEFAULT_TZ, rules });
      const approval = approvals.find((a) => a.employeeId === e.id);
      const changedSinceApproval = !!approval && mine.some((p) => p.createdAt > approval.approvedAt);
      return { employee: e, site: e.siteId ? (siteName.get(e.siteId) ?? "—") : "—", calc, approval, status: statusOf(calc, { locked: !!lock, approval, ended, changedSinceApproval }) };
    })
    .filter((r) => r.calc.worked > 0 || r.calc.rostered > 0 || r.calc.exceptions.length > 0 || r.approval);

  return {
    period,
    ended,
    prev,
    next,
    lock: lock ?? null,
    sites: siteRows,
    rows,
    approved: rows.filter((r) => r.status === "approved" || r.status === "locked").length,
    withExceptions: rows.filter((r) => r.calc.exceptions.length > 0),
  };
}
export type PeriodTimesheets = Awaited<ReturnType<typeof periodTimesheets>>;

/** T3: one employee's timesheet with every punch (including replaced ones) and its history. */
export async function employeeTimesheet(tx: Tx, tenantId: string, employeeId: string, opts: { period?: string; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const [employee] = await tx.select().from(employees).where(eq(employees.id, employeeId));
  if (!employee) return null;
  const { tenant, period, ended, prev, next } = await resolvePeriod(tx, tenantId, opts.period, now);
  const rules = timesheetRules(tenant.timesheetRules);
  const key = timesheetKey(employeeId, period.startYmd);
  const [site, punchRows, shiftRows, [approval], [lock], activity, leave] = await sequential([
    employee.siteId ? tx.select().from(sites).where(eq(sites.id, employee.siteId)) : Promise.resolve([]),
    tx
      .select({ ...punchCols, device: devices.name })
      .from(punches)
      .leftJoin(devices, eq(devices.id, punches.deviceId))
      .where(and(eq(punches.employeeId, employeeId), gte(punches.punchedAt, period.start), lt(punches.punchedAt, period.end)))
      .orderBy(asc(punches.punchedAt), asc(punches.createdAt)),
    tx
      .select()
      .from(shifts)
      .where(and(eq(shifts.employeeId, employeeId), gte(shifts.startsAt, period.start), lt(shifts.startsAt, period.end), eq(shifts.status, "published")))
      .orderBy(asc(shifts.startsAt)),
    tx
      .select({ approvedAt: timesheetApprovals.approvedAt, hours: timesheetApprovals.hours, by: users.name })
      .from(timesheetApprovals)
      .leftJoin(users, eq(users.id, timesheetApprovals.approvedBy))
      .where(and(eq(timesheetApprovals.employeeId, employeeId), eq(timesheetApprovals.periodStart, period.startYmd))),
    tx.select({ lockedAt: payPeriodLocks.lockedAt, by: users.name }).from(payPeriodLocks).leftJoin(users, eq(users.id, payPeriodLocks.lockedBy)).where(eq(payPeriodLocks.periodStart, period.startYmd)),
    tx
      .select({ action: auditLog.action, meta: auditLog.meta, createdAt: auditLog.createdAt, actor: users.name, photoUrl: users.photoUrl })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.actorUserId))
      .where(and(eq(auditLog.entity, "timesheet"), eq(auditLog.entityId, key)))
      .orderBy(desc(auditLog.createdAt))
      .limit(5),
    leaveBetween(tx, period.startYmd, addDays(period.startYmd, period.days - 1), { employeeId }),
  ]);
  const editorIds = [...new Set(punchRows.map((p) => p.editedBy).filter((x): x is string => !!x))];
  const editors = editorIds.length ? await tx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, editorIds)) : [];
  const counted = countable(punchRows, lock?.lockedAt ?? null);
  const calc = calcTimesheet({ punches: counted, shifts: shiftRows, today: ymdIn(now), tz: DEFAULT_TZ, rules });
  const changedSinceApproval = !!approval && counted.some((p) => p.createdAt > approval.approvedAt);

  return {
    employee,
    site: site[0] ?? null,
    period,
    ended,
    prev,
    next,
    lock: lock ?? null,
    approval: approval ?? null,
    changedSinceApproval,
    status: statusOf(calc, { locked: !!lock, approval, ended, changedSinceApproval }),
    calc,
    punches: punchRows.map((p) => ({ ...p, editor: editors.find((u) => u.id === p.editedBy)?.name ?? null, afterLock: !!lock && p.createdAt > lock.lockedAt })),
    shifts: shiftRows,
    leave: leave.filter((l) => l.status === "approved"),
    activity,
  };
}
export type EmployeeTimesheet = NonNullable<Awaited<ReturnType<typeof employeeTimesheet>>>;
