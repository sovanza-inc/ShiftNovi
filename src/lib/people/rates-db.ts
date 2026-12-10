import "server-only";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import type { Tx } from "@/db";
import { employees, payAdjustments, payRateChanges, payrollExports, tenants, timesheetApprovals } from "@/db/schema";
import { BASELINE_DATE, rateOn, retrospectiveImpact, type RateChange } from "./rates";

export * from "./rates";
export { applyDueRates } from "./rates-apply";
import { applyDueRates } from "./rates-apply";

export async function listRateChanges(tx: Tx, employeeId: string): Promise<RateChange[]> {
  const rows = await tx.select().from(payRateChanges).where(eq(payRateChanges.employeeId, employeeId)).orderBy(desc(payRateChanges.effectiveFrom));
  return rows.map((r) => ({ effectiveFrom: r.effectiveFrom, hourlyRate: Number(r.hourlyRate) }));
}

/**
 * Record a base-rate change effective on a day. The first change also keeps the rate before it as a baseline, so history
 * is complete. Nothing is recorded when the rate wouldn't change. A change dated before today flags the approved
 * timesheets and payroll exports it touches. Returns what happened.
 */
export async function recordRateChange(tx: Tx, p: { tenantId: string; userId: string; employeeId: string; effective: string; rate: number; today: string }) {
  const [emp] = await tx.select({ rate: employees.hourlyRate }).from(employees).where(eq(employees.id, p.employeeId));
  const existing = await listRateChanges(tx, p.employeeId);
  const at = rateOn(existing, p.effective) ?? (emp?.rate !== null && emp?.rate !== undefined ? Number(emp.rate) : null);
  const sameDay = existing.some((c) => c.effectiveFrom === p.effective);
  if (at !== null && Math.abs(at - p.rate) < 0.005 && !sameDay) return { changed: false, approved: [] as string[], exported: [] as string[] };
  if (!existing.length && emp?.rate !== null && emp?.rate !== undefined)
    await tx.insert(payRateChanges).values({ tenantId: p.tenantId, employeeId: p.employeeId, effectiveFrom: BASELINE_DATE, hourlyRate: emp.rate, createdBy: p.userId }).onConflictDoNothing();
  await tx
    .insert(payRateChanges)
    .values({ tenantId: p.tenantId, employeeId: p.employeeId, effectiveFrom: p.effective, hourlyRate: p.rate.toFixed(2), createdBy: p.userId })
    .onConflictDoUpdate({ target: [payRateChanges.employeeId, payRateChanges.effectiveFrom], set: { hourlyRate: p.rate.toFixed(2), createdBy: p.userId } });
  await applyDueRates(tx, p.today);

  if (p.effective >= p.today) return { changed: true, approved: [], exported: [] };
  const [t] = await tx.select({ anchor: tenants.payPeriodStart, days: tenants.payPeriodDays }).from(tenants);
  const approvedRows = await tx.select({ s: timesheetApprovals.periodStart }).from(timesheetApprovals).where(eq(timesheetApprovals.employeeId, p.employeeId));
  const exportedRows = await tx.select({ s: payrollExports.periodStart }).from(payrollExports).where(and(isNull(payrollExports.voidedAt), eq(payrollExports.includesHours, true)));
  const hit = retrospectiveImpact({ effectiveFrom: p.effective, today: p.today, anchor: t.anchor, days: t.days, approvedPeriods: approvedRows.map((r) => r.s), exportedPeriods: exportedRows.map((r) => r.s) });
  const reason = `Pay rate changed to $${p.rate.toFixed(2)}/h from ${p.effective}`;
  const flags = [
    ...hit.approved.map((s) => ({ s, kind: "approved_timesheet" })),
    ...hit.exported.map((s) => ({ s, kind: "exported" })),
  ];
  for (const f of flags) await tx.insert(payAdjustments).values({ tenantId: p.tenantId, employeeId: p.employeeId, periodStart: f.s, kind: f.kind, reason }).onConflictDoNothing();
  return { changed: true, approved: hit.approved, exported: hit.exported };
}

export async function listOpenAdjustments(tx: Tx) {
  const rows = await tx
    .select({ a: payAdjustments, first: employees.firstName, last: employees.lastName })
    .from(payAdjustments)
    .innerJoin(employees, eq(employees.id, payAdjustments.employeeId))
    .where(isNull(payAdjustments.resolvedAt))
    .orderBy(asc(payAdjustments.periodStart), asc(employees.firstName));
  return rows.map(({ a, first, last }) => ({ ...a, person: `${first} ${last}` }));
}

export async function resolveAdjustment(tx: Tx, id: string, userId: string, note: string) {
  const [row] = await tx
    .update(payAdjustments)
    .set({ resolvedAt: new Date(), resolvedBy: userId, resolutionNote: note || null })
    .where(and(eq(payAdjustments.id, id), isNull(payAdjustments.resolvedAt)))
    .returning({ employeeId: payAdjustments.employeeId, periodStart: payAdjustments.periodStart });
  return row ?? null;
}
