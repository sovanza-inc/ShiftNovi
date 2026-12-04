import "server-only";
import { planHas, planOf } from "@/lib/nav";
import { and, asc, desc, eq, gte, ilike, inArray, or, type SQL } from "drizzle-orm";
import { sequential, type Tx } from "@/db";
import { auditLog, availabilityPeriods, deviceUsers, devices, employees, leaveRequests, leaveTypes, sites, teams, tenants, users } from "@/db/schema";
import { ymdIn } from "@/lib/dates";
import { type PersonType, tabsFor } from "./rules";

export type PeopleFilters = { q?: string; type?: string; site?: string; status?: string; page?: number };
export const PAGE_SIZE = 20;

/** People list: search by name, Person ID or email; filter by type, site and employment status. */
export async function listPeople(tx: Tx, f: PeopleFilters) {
  const where: (SQL | undefined)[] = [
    f.q ? or(ilike(employees.firstName, `%${f.q}%`), ilike(employees.lastName, `%${f.q}%`), ilike(employees.code, `%${f.q}%`), ilike(employees.email, `%${f.q}%`)) : undefined,
    f.type ? eq(employees.personType, f.type as PersonType) : undefined,
    f.site ? eq(employees.siteId, f.site) : undefined,
    f.status ? eq(employees.employmentStatus, f.status as (typeof employees.employmentStatus.enumValues)[number]) : undefined,
  ];
  const [rows, siteRows] = await sequential([
    tx
      .select({ e: employees, site: sites.name })
      .from(employees)
      .leftJoin(sites, eq(sites.id, employees.siteId))
      .where(and(...where))
      .orderBy(asc(employees.firstName), asc(employees.lastName)),
    tx.select({ id: sites.id, name: sites.name }).from(sites).orderBy(asc(sites.name)),
  ]);
  const page = Math.max(1, f.page ?? 1);
  return { total: rows.length, page, pages: Math.max(1, Math.ceil(rows.length / PAGE_SIZE)), rows: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), sites: siteRows };
}

/** Everything the profile tabs need for one person. */
export async function loadPerson(tx: Tx, tenantId: string, id: string) {
  const [person] = await tx.select().from(employees).where(eq(employees.id, id));
  if (!person) return null;
  const today = ymdIn(new Date());
  const [[tenant], siteRows, teamRows, staff, periods, leave, history, pins] = await sequential([
    tx.select({ payrollAddon: tenants.payrollAddon, planCode: tenants.planCode }).from(tenants).where(eq(tenants.id, tenantId)),
    tx.select({ id: sites.id, name: sites.name, timezone: sites.timezone }).from(sites).orderBy(asc(sites.name)),
    tx.select({ id: teams.id, name: teams.name }).from(teams).orderBy(asc(teams.name)),
    tx
      .select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName, managerId: employees.managerId, jobTitle: employees.jobTitle, tags: employees.tags })
      .from(employees)
      .orderBy(asc(employees.firstName)),
    tx
      .select()
      .from(availabilityPeriods)
      .where(and(eq(availabilityPeriods.employeeId, id), gte(availabilityPeriods.endDate, today)))
      .orderBy(asc(availabilityPeriods.startDate)),
    tx
      .select({ id: leaveRequests.id, type: leaveTypes.name, start: leaveRequests.startDate, end: leaveRequests.endDate, status: leaveRequests.status })
      .from(leaveRequests)
      .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
      .where(and(eq(leaveRequests.employeeId, id), eq(leaveRequests.status, "approved"), gte(leaveRequests.endDate, today)))
      .orderBy(asc(leaveRequests.startDate)),
    tx
      .select({ action: auditLog.action, meta: auditLog.meta, at: auditLog.createdAt, actor: users.name })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.actorUserId))
      .where(and(eq(auditLog.entity, "person"), eq(auditLog.entityId, id)))
      .orderBy(desc(auditLog.createdAt))
      .limit(30),
    tx
      .select({ pin: deviceUsers.pin, name: deviceUsers.name, device: devices.name, deviceId: devices.id })
      .from(deviceUsers)
      .innerJoin(devices, eq(devices.id, deviceUsers.deviceId))
      .where(eq(deviceUsers.employeeId, id)),
  ]);
  const login = person.userId ? (await tx.select({ email: users.email, lastLoginAt: users.lastLoginAt }).from(users).where(eq(users.id, person.userId)))[0] : null;
  return {
    person,
    tabs: tabsFor(person.personType, { payroll: tenant.payrollAddon, forms: planHas(planOf(tenant.planCode), "forms") }),
    tenant,
    sites: siteRows,
    teams: teamRows,
    staff: staff.filter((s) => s.id !== id),
    managerOf: new Map(staff.map((s) => [s.id, s.managerId])),
    jobTitles: [...new Set(staff.map((s) => s.jobTitle).filter((x): x is string => !!x))].sort(),
    tagOptions: [...new Set(staff.flatMap((s) => s.tags))].sort(),
    periods,
    leave,
    history,
    pins,
    login,
  };
}
export type PersonProfile = NonNullable<Awaited<ReturnType<typeof loadPerson>>>;

/** Person IDs already used, compared without case, for the uniqueness check. */
export async function personIdTaken(tx: Tx, code: string, exceptId?: string) {
  const rows = await tx
    .select({ id: employees.id })
    .from(employees)
    .where(ilike(employees.code, code.replace(/[%_]/g, "")));
  return rows.some((r) => r.id !== exceptId);
}

export const employeeIdsIn = (tx: Tx, ids: string[]) => (ids.length ? tx.select({ id: employees.id }).from(employees).where(inArray(employees.id, ids)) : Promise.resolve([]));
