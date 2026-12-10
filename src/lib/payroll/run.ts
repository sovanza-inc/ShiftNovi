import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import type { Tx } from "@/db";
import { auditLog, employees, expenseClaims, leaveRequests, mileageTrips, payrollExports, productionRecords } from "@/db/schema";
import { addDays, ymdIn } from "@/lib/dates";
import { applyDueRates } from "@/lib/people/rates-db";
import { periodTimesheets } from "@/lib/timesheets";
import { companyMappings, exportReadiness, payCategories } from "./index";
import { type PayrollPerson, payrollCsv, preparePayroll } from "./run-rules";

export * from "./run-rules";

const key = <T extends { employeeId: string }>(rows: T[], f: (r: T) => number) => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.employeeId, (m.get(r.employeeId) ?? 0) + f(r));
  return m;
};

/**
 * What a payroll export for a pay period would contain right now: approved timesheet hours and approved leave (first
 * export of the period only), and approved expenses, mileage and production that haven't gone out in an earlier export.
 */
export async function loadPayrollRun(tx: Tx, tenantId: string, periodStart?: string) {
  await applyDueRates(tx, ymdIn(new Date()));
  const ts = await periodTimesheets(tx, tenantId, { period: periodStart });
  const from = ts.period.startYmd;
  const to = addDays(from, ts.period.days - 1);
  const { company, leave } = await companyMappings(tx, tenantId);

  const past = await tx.select({ id: payrollExports.id, includesHours: payrollExports.includesHours }).from(payrollExports).where(and(eq(payrollExports.periodStart, from), isNull(payrollExports.voidedAt)));
  const includeHours = !past.some((p) => p.includesHours);

  const leaveRows = await tx
    .select({ employeeId: leaveRequests.employeeId, hours: leaveRequests.hours })
    .from(leaveRequests)
    .where(and(eq(leaveRequests.status, "approved"), gte(leaveRequests.startDate, from), lte(leaveRequests.startDate, to)));
  const claims = await tx
    .select({ id: expenseClaims.id, employeeId: expenseClaims.employeeId, cents: expenseClaims.amountCents })
    .from(expenseClaims)
    .where(and(eq(expenseClaims.status, "approved"), isNull(expenseClaims.payrollExportId), gte(expenseClaims.spentOn, from), lte(expenseClaims.spentOn, to)));
  const trips = await tx
    .select({ id: mileageTrips.id, employeeId: mileageTrips.employeeId, cents: mileageTrips.amountCents })
    .from(mileageTrips)
    .where(and(eq(mileageTrips.status, "approved"), isNull(mileageTrips.payrollExportId), gte(mileageTrips.tripDate, from), lte(mileageTrips.tripDate, to)));
  const output = await tx
    .select({ id: productionRecords.id, employeeId: productionRecords.employeeId, cents: productionRecords.amountCents })
    .from(productionRecords)
    .where(and(eq(productionRecords.status, "approved"), isNull(productionRecords.payrollExportId), gte(productionRecords.workDate, from), lte(productionRecords.workDate, to)));

  const leaveH = key(leaveRows, (r) => Number(r.hours));
  const exp = key(claims, (r) => r.cents);
  const mil = key(trips, (r) => r.cents);
  const prod = key(output, (r) => r.cents);

  // Everyone, not only people with time data: someone with just an approved expense or leave still gets paid.
  const everyone = await tx.select().from(employees).orderBy(asc(employees.firstName), asc(employees.lastName));
  const byId = new Map(ts.rows.map((r) => [r.employee.id, r]));
  const people: PayrollPerson[] = everyone.map((e) => {
    const r = byId.get(e.id);
    const cats = payCategories({ hourlyRate: e.hourlyRate ? Number(e.hourlyRate) : null, leaveTypes: leave, company, person: e.payrollMappings });
    const ready = exportReadiness({ excluded: e.payrollExcluded, externalId: e.payrollExternalId, rows: cats });
    return {
      id: e.id,
      name: `${e.firstName} ${e.lastName}`,
      code: e.code ?? "",
      payrollId: e.payrollExternalId ?? "",
      ready: ready.ready,
      reason: ready.detail || ready.label,
      timesheetOk: !r || r.status === "approved" || r.status === "locked",
      ordinary: r?.calc.ordinary ?? 0,
      overtime: r?.calc.overtime ?? 0,
      leave: leaveH.get(e.id) ?? 0,
      expensesCents: exp.get(e.id) ?? 0,
      mileageCents: mil.get(e.id) ?? 0,
      productionCents: prod.get(e.id) ?? 0,
    };
  });
  const prep = preparePayroll(people, includeHours);
  const included = new Set(prep.lines.map((l) => l.person.id));
  const pick = (rows: { id: string; employeeId: string }[]) => rows.filter((r) => included.has(r.employeeId)).map((r) => r.id);
  return { period: ts.period, includeHours, prep, ids: { claims: pick(claims), trips: pick(trips), output: pick(output) } };
}

export async function listExports(tx: Tx) {
  return tx
    .select({ id: payrollExports.id, periodLabel: payrollExports.periodLabel, includesHours: payrollExports.includesHours, people: payrollExports.people, totals: payrollExports.totals, createdAt: payrollExports.createdAt, paidAt: payrollExports.paidAt, voidedAt: payrollExports.voidedAt })
    .from(payrollExports)
    .orderBy(desc(payrollExports.createdAt))
    .limit(50);
}

/**
 * Create the export for a pay period and mark what went into it, so a second click exports only what is new.
 * Returns the export id, or why there was nothing to export.
 */
export async function createPayrollExport(tx: Tx, tenantId: string, userId: string, periodStart?: string): Promise<{ id: string } | { error: string }> {
  const run = await loadPayrollRun(tx, tenantId, periodStart);
  if (!run.prep.lines.length) return { error: run.prep.blocked.length ? "Everyone with data for this period is blocked. Fix the issues listed first." : "Nothing new to export for this period." };
  const csv = payrollCsv(run.period.label, run.prep.lines);
  const [row] = await tx
    .insert(payrollExports)
    .values({ tenantId, periodStart: run.period.startYmd, periodLabel: run.period.label, includesHours: run.includeHours, people: run.prep.totals.people, totals: run.prep.totals, csv, createdBy: userId })
    .returning({ id: payrollExports.id });
  if (run.ids.claims.length) await tx.update(expenseClaims).set({ payrollExportId: row.id }).where(inArray(expenseClaims.id, run.ids.claims));
  if (run.ids.trips.length) await tx.update(mileageTrips).set({ payrollExportId: row.id }).where(inArray(mileageTrips.id, run.ids.trips));
  if (run.ids.output.length) await tx.update(productionRecords).set({ payrollExportId: row.id }).where(inArray(productionRecords.id, run.ids.output));
  await tx.insert(auditLog).values({
    tenantId,
    actorUserId: userId,
    action: "payroll.export",
    entity: "tenant",
    entityId: tenantId,
    meta: { period: run.period.label, people: run.prep.totals.people, includesHours: run.includeHours, claims: run.ids.claims.length, trips: run.ids.trips.length, production: run.ids.output.length },
  });
  return { id: row.id };
}

/** Mark an export paid: payroll has processed it. Returns false when it isn't in a state that allows that. */
export async function markExportPaid(tx: Tx, tenantId: string, userId: string, id: string) {
  const [row] = await tx
    .update(payrollExports)
    .set({ paidAt: new Date(), paidBy: userId })
    .where(and(eq(payrollExports.id, id), isNull(payrollExports.paidAt), isNull(payrollExports.voidedAt)))
    .returning({ label: payrollExports.periodLabel });
  if (!row) return false;
  await tx.insert(auditLog).values({ tenantId, actorUserId: userId, action: "payroll.paid", entity: "tenant", entityId: tenantId, meta: { exportId: id, period: row.label } });
  return true;
}

/** Void an export that hasn't been paid: what it contained can be exported again. Returns false when it can't be voided. */
export async function voidExport(tx: Tx, tenantId: string, userId: string, id: string) {
  const [row] = await tx
    .update(payrollExports)
    .set({ voidedAt: new Date(), voidedBy: userId })
    .where(and(eq(payrollExports.id, id), isNull(payrollExports.paidAt), isNull(payrollExports.voidedAt)))
    .returning({ label: payrollExports.periodLabel });
  if (!row) return false;
  await tx.update(expenseClaims).set({ payrollExportId: null }).where(eq(expenseClaims.payrollExportId, id));
  await tx.update(mileageTrips).set({ payrollExportId: null }).where(eq(mileageTrips.payrollExportId, id));
  await tx.update(productionRecords).set({ payrollExportId: null }).where(eq(productionRecords.payrollExportId, id));
  await tx.insert(auditLog).values({ tenantId, actorUserId: userId, action: "payroll.void", entity: "tenant", entityId: tenantId, meta: { exportId: id, period: row.label } });
  return true;
}
