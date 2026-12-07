import "server-only";
import { and, asc, desc, eq, like } from "drizzle-orm";
import type { Tx } from "@/db";
import { auditLog, employees, leaveTypes, tenants, users } from "@/db/schema";
import { payPeriodAt } from "@/lib/attendance/workforce";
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
  const [t] = await tx.select({ anchor: tenants.payPeriodStart, days: tenants.payPeriodDays }).from(tenants).where(eq(tenants.id, tenantId));
  const { company, leave } = await companyMappings(tx, tenantId);
  const rows = payCategories({ hourlyRate: person.hourlyRate ? Number(person.hourlyRate) : null, leaveTypes: leave, company, person: person.payrollMappings });
  const history = await tx
    .select({ at: auditLog.createdAt, action: auditLog.action, meta: auditLog.meta, actor: users.name })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorUserId))
    .where(and(eq(auditLog.entity, "person"), eq(auditLog.entityId, person.id), like(auditLog.action, "payroll.%")))
    .orderBy(desc(auditLog.createdAt))
    .limit(20);
  return {
    provider: payrollProvider(),
    employeeMapped: Boolean(person.payrollExternalId),
    rows,
    blocked: exportBlocked(rows),
    period: payPeriodAt(t.anchor, t.days),
    history,
  };
}
export type PersonPayroll = Awaited<ReturnType<typeof loadPayroll>>;
