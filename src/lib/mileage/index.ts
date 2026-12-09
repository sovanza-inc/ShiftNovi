import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, type SQL } from "drizzle-orm";
import type { Tx } from "@/db";
import { employees, mileageAttachments, mileageTrips, tenants, users } from "@/db/schema";
import { type MileageSettings, type TripStatus, withSettings } from "./rules";

export * from "./rules";

export async function mileageSettings(tx: Tx, tenantId: string): Promise<MileageSettings> {
  const [t] = await tx.select({ s: tenants.mileageSettings }).from(tenants).where(eq(tenants.id, tenantId));
  return withSettings(t?.s);
}

export type TripFilters = { employeeId?: string; status?: TripStatus; from?: string; to?: string };

/** Trips with the person and number of photos, newest first (up to 500). */
export async function listTrips(tx: Tx, f: TripFilters = {}) {
  const where: SQL[] = [];
  if (f.employeeId) where.push(eq(mileageTrips.employeeId, f.employeeId));
  if (f.status) where.push(eq(mileageTrips.status, f.status));
  if (f.from) where.push(gte(mileageTrips.tripDate, f.from));
  if (f.to) where.push(lte(mileageTrips.tripDate, f.to));
  const rows = await tx
    .select({ t: mileageTrips, first: employees.firstName, last: employees.lastName })
    .from(mileageTrips)
    .innerJoin(employees, eq(employees.id, mileageTrips.employeeId))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(mileageTrips.tripDate), desc(mileageTrips.createdAt))
    .limit(500);
  const ids = rows.map((r) => r.t.id);
  const photos = ids.length ? await tx.select({ tripId: mileageAttachments.tripId }).from(mileageAttachments).where(inArray(mileageAttachments.tripId, ids)) : [];
  const count = new Map<string, number>();
  for (const p of photos) count.set(p.tripId, (count.get(p.tripId) ?? 0) + 1);
  return rows.map(({ t, ...x }) => ({ ...t, ...x, person: `${x.first} ${x.last}`, photos: count.get(t.id) ?? 0 }));
}
export type TripRow = Awaited<ReturnType<typeof listTrips>>[number];

/** One trip with its person, decider and photos. */
export async function loadTrip(tx: Tx, id: string) {
  const [row] = await tx
    .select({ t: mileageTrips, first: employees.firstName, last: employees.lastName, userId: employees.userId, decider: users.name })
    .from(mileageTrips)
    .innerJoin(employees, eq(employees.id, mileageTrips.employeeId))
    .leftJoin(users, eq(users.id, mileageTrips.decidedBy))
    .where(eq(mileageTrips.id, id));
  if (!row) return null;
  const attachments = await tx
    .select({ id: mileageAttachments.id, name: mileageAttachments.name })
    .from(mileageAttachments)
    .where(eq(mileageAttachments.tripId, id))
    .orderBy(asc(mileageAttachments.createdAt));
  return { ...row, attachments };
}
