import "server-only";
import { and, asc, desc, eq, gte, like, lte } from "drizzle-orm";
import type { Tx } from "@/db";
import { auditLog, employees, expenseClaims, leaveTypes, mileageTrips, productionActivities, productionRecords, tenants, users } from "@/db/schema";
import { summariseApproved } from "@/lib/production/rules";
import { payPeriodAt } from "@/lib/attendance/workforce";
import { addDays } from "@/lib/dates";
import { planHas, planOf } from "@/lib/nav";
import { exportBlocked, payCategories } from "./rules";

export * from "./rules";

/** No payroll provider can be connected yet (Xero / MYOB / QuickBooks developer accounts are pending). */
export const payrollProvider = (): { name: string } | null => null;

/** Company defaults for the mapping table: base categories plus active leave types (which default to their payroll code). */
export async function companyMappings(tx: Tx, tenantId: string) {
  const [t] = await tx.select({ m: tenants.payrollMappings }).from(tenants).where(eq(tenants.id, tenantId));
  const leave = await tx
    .select({ id: leaveTypes.id, name: leaveTypes.name, payrollCode: leaveTypes.payrollCode, paid: leaveTypes.paid })
    .from(leaveTypes)
    .where(eq(leaveTypes.active, true))
    .orderBy(asc(leaveTypes.sortOrder));
  return { company: t?.m ?? {}, leave };
}

/** Everything the People → Payroll tab shows (§3–8). Production, expenses, mileage and exports start with those modules. */
export async function loadPayroll(tx: Tx, tenantId: string, person: typeof employees.$inferSelect) {
  const [t] = await tx.select({ anchor: tenants.payPeriodStart, days: tenants.payPeriodDays, plan: tenants.planCode }).from(tenants).where(eq(tenants.id, tenantId));
  const { company, leave } = await companyMappings(tx, tenantId);
  const rows = payCategories({ hourlyRate: person.hourlyRate ? Number(person.hourlyRate) : null, leaveTypes: leave, company, person: person.payrollMappings });
  const history = await tx
    .select({ at: auditLog.createdAt, action: auditLog.action, meta: auditLog.meta, actor: users.name })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorUserId))
    .where(and(eq(auditLog.entity, "person"), eq(auditLog.entityId, person.id), like(auditLog.action, "payroll.%")))
    .orderBy(desc(auditLog.createdAt))
    .limit(20);
  const period = payPeriodAt(t.anchor, t.days);
  // Approved expense claims for the pay period (mileage will be kept separate so nothing is counted twice).
  const claims = planHas(planOf(t.plan), "expenses")
    ? await tx
        .select({ cents: expenseClaims.amountCents })
        .from(expenseClaims)
        .where(
          and(
            eq(expenseClaims.employeeId, person.id),
            eq(expenseClaims.status, "approved"),
            gte(expenseClaims.spentOn, period.startYmd),
            lte(expenseClaims.spentOn, addDays(period.startYmd, t.days - 1)),
          ),
        )
    : null;
  // Approved mileage trips for the same period. Only personal-vehicle trips carry a reimbursement.
  const trips = planHas(planOf(t.plan), "mileage")
    ? await tx
        .select({ tenthKm: mileageTrips.tenthKm, cents: mileageTrips.amountCents })
        .from(mileageTrips)
        .where(
          and(
            eq(mileageTrips.employeeId, person.id),
            eq(mileageTrips.status, "approved"),
            gte(mileageTrips.tripDate, period.startYmd),
            lte(mileageTrips.tripDate, addDays(period.startYmd, t.days - 1)),
          ),
        )
    : null;
  // Approved production for the same period, kept separate by unit so different measurements are never added together.
  const output = planHas(planOf(t.plan), "production")
    ? await tx
        .select({ unit: productionActivities.unit, hundredths: productionRecords.quantityHundredths, amountCents: productionRecords.amountCents })
        .from(productionRecords)
        .innerJoin(productionActivities, eq(productionActivities.id, productionRecords.activityId))
        .where(
          and(
            eq(productionRecords.employeeId, person.id),
            eq(productionRecords.status, "approved"),
            gte(productionRecords.workDate, period.startYmd),
            lte(productionRecords.workDate, addDays(period.startYmd, t.days - 1)),
          ),
        )
    : null;
  return {
    provider: payrollProvider(),
    employeeMapped: Boolean(person.payrollExternalId),
    rows,
    blocked: exportBlocked(rows),
    period,
    expenses: claims ? { count: claims.length, cents: claims.reduce((n, c) => n + c.cents, 0) } : null,
    production: output ? summariseApproved(output.map((o) => ({ ...o, status: "approved" as const }))) : null,
    mileage: trips ? { count: trips.length, tenthKm: trips.reduce((n, x) => n + x.tenthKm, 0), cents: trips.reduce((n, x) => n + x.cents, 0) } : null,
    history,
  };
}
export type PersonPayroll = Awaited<ReturnType<typeof loadPayroll>>;
