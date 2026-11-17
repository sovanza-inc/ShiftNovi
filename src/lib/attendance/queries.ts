import "server-only";
import { and, count, countDistinct, desc, eq, gte, isNull } from "drizzle-orm";
import { sequential, type Tx } from "@/db";
import { devices, employees, punches, sites, unknownDevices } from "@/db/schema";

export function todaysPunches(tx: Tx, since: Date, opts: { limit?: number; employeeId?: string; deviceId?: string } = {}) {
  return tx
    .select({
      id: punches.id,
      punchedAt: punches.punchedAt,
      type: punches.type,
      source: punches.source,
      verifyMode: punches.verifyMode,
      withinGeofence: punches.withinGeofence,
      firstName: employees.firstName,
      lastName: employees.lastName,
      jobTitle: employees.jobTitle,
      devicePin: punches.devicePin,
      site: sites.name,
      device: devices.name,
    })
    .from(punches)
    .leftJoin(employees, eq(employees.id, punches.employeeId))
    .leftJoin(sites, eq(sites.id, punches.siteId))
    .leftJoin(devices, eq(devices.id, punches.deviceId))
    .where(
      and(
        gte(punches.punchedAt, since),
        isNull(punches.voidedAt),
        opts.employeeId ? eq(punches.employeeId, opts.employeeId) : undefined,
        opts.deviceId ? eq(punches.deviceId, opts.deviceId) : undefined,
      ),
    )
    .orderBy(desc(punches.punchedAt))
    .limit(opts.limit ?? 50);
}

export async function dashboardStats(tx: Tx, since: Date) {
  const [[emp], [today], deviceRows] = await sequential([
    tx.select({ n: count() }).from(employees).where(eq(employees.status, "active")),
    tx
      .select({ punches: count(), clockedIn: countDistinct(punches.employeeId) })
      .from(punches)
      .where(and(gte(punches.punchedAt, since), eq(punches.type, "in"))),
    tx
      .select({ id: devices.id, name: devices.name, status: devices.status, lastSeenAt: devices.lastSeenAt, site: sites.name })
      .from(devices)
      .leftJoin(sites, eq(sites.id, devices.siteId))
      .orderBy(devices.name),
  ]);
  return { employees: emp.n, punchesToday: today.punches, clockedIn: today.clockedIn, devices: deviceRows };
}

/** DV9: terminals that called in recently without being registered anywhere (not tenant data). */
export function recentUnknownDevices(tx: Tx, days = 14) {
  return tx
    .select()
    .from(unknownDevices)
    .where(gte(unknownDevices.lastSeenAt, new Date(Date.now() - days * 86400_000)))
    .orderBy(desc(unknownDevices.lastSeenAt))
    .limit(10);
}
