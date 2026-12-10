import "server-only";
import { asc, desc, eq, inArray } from "drizzle-orm";
import type { Tx } from "@/db";
import { employees, sites, visitors } from "@/db/schema";

export * from "./rules";

/** Visitors with host and site names. Expected and on-site first, then recent departures (up to 300). */
export async function listVisitors(tx: Tx) {
  const rows = await tx
    .select({ v: visitors, hostFirst: employees.firstName, hostLast: employees.lastName, site: sites.name })
    .from(visitors)
    .leftJoin(employees, eq(employees.id, visitors.hostId))
    .leftJoin(sites, eq(sites.id, visitors.siteId))
    .orderBy(asc(visitors.expectedDate), desc(visitors.createdAt))
    .limit(300);
  return rows.map(({ v, ...x }) => ({ ...v, host: x.hostFirst ? `${x.hostFirst} ${x.hostLast}` : "", site: x.site ?? "" }));
}
export type VisitorRow = Awaited<ReturnType<typeof listVisitors>>[number];

export async function visitorPickers(tx: Tx) {
  const [staff, siteRows] = [
    await tx.select({ id: employees.id, first: employees.firstName, last: employees.lastName }).from(employees).where(inArray(employees.status, ["active"])).orderBy(asc(employees.firstName)),
    await tx.select({ id: sites.id, name: sites.name }).from(sites).orderBy(asc(sites.name)),
  ];
  return { staff: staff.map((s) => ({ id: s.id, name: `${s.first} ${s.last}` })), sites: siteRows };
}
