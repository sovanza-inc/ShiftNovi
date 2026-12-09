import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, type SQL } from "drizzle-orm";
import type { Tx } from "@/db";
import { employees, productionActivities, productionAttachments, productionRecords, users } from "@/db/schema";
import type { ProductionStatus } from "./rules";

export * from "./rules";

export async function listActivities(tx: Tx, opts: { onlyActive?: boolean } = {}) {
  const rows = await tx
    .select()
    .from(productionActivities)
    .where(opts.onlyActive ? eq(productionActivities.active, true) : undefined)
    .orderBy(asc(productionActivities.name));
  return rows.map((a) => ({ ...a, rateCents: a.rateCents === null ? null : Number(a.rateCents) }));
}

export type RecordFilters = { employeeId?: string; activityId?: string; status?: ProductionStatus; from?: string; to?: string };

/** Records with the person, activity and photo count, newest first (up to 500). */
export async function listRecords(tx: Tx, f: RecordFilters = {}) {
  const where: SQL[] = [];
  if (f.employeeId) where.push(eq(productionRecords.employeeId, f.employeeId));
  if (f.activityId) where.push(eq(productionRecords.activityId, f.activityId));
  if (f.status) where.push(eq(productionRecords.status, f.status));
  if (f.from) where.push(gte(productionRecords.workDate, f.from));
  if (f.to) where.push(lte(productionRecords.workDate, f.to));
  const rows = await tx
    .select({ r: productionRecords, first: employees.firstName, last: employees.lastName, activity: productionActivities.name, unit: productionActivities.unit })
    .from(productionRecords)
    .innerJoin(employees, eq(employees.id, productionRecords.employeeId))
    .innerJoin(productionActivities, eq(productionActivities.id, productionRecords.activityId))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(productionRecords.workDate), desc(productionRecords.createdAt))
    .limit(500);
  const ids = rows.map((x) => x.r.id);
  const photos = ids.length ? await tx.select({ recordId: productionAttachments.recordId }).from(productionAttachments).where(inArray(productionAttachments.recordId, ids)) : [];
  const count = new Map<string, number>();
  for (const p of photos) count.set(p.recordId, (count.get(p.recordId) ?? 0) + 1);
  return rows.map(({ r, first, last, activity, unit }) => ({
    ...r,
    person: `${first} ${last}`,
    activity,
    unit,
    hundredths: r.quantityHundredths,
    jobRef: r.jobRef ?? "",
    photos: count.get(r.id) ?? 0,
  }));
}
export type RecordRow = Awaited<ReturnType<typeof listRecords>>[number];

/** One record with its person, activity, decider and photos. */
export async function loadRecord(tx: Tx, id: string) {
  const [row] = await tx
    .select({
      r: productionRecords,
      first: employees.firstName,
      last: employees.lastName,
      userId: employees.userId,
      activity: productionActivities.name,
      unit: productionActivities.unit,
      decider: users.name,
    })
    .from(productionRecords)
    .innerJoin(employees, eq(employees.id, productionRecords.employeeId))
    .innerJoin(productionActivities, eq(productionActivities.id, productionRecords.activityId))
    .leftJoin(users, eq(users.id, productionRecords.decidedBy))
    .where(eq(productionRecords.id, id));
  if (!row) return null;
  const attachments = await tx
    .select({ id: productionAttachments.id, name: productionAttachments.name })
    .from(productionAttachments)
    .where(eq(productionAttachments.recordId, id))
    .orderBy(asc(productionAttachments.createdAt));
  return { ...row, attachments };
}
