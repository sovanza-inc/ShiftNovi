import "server-only";
import { and, asc, desc, eq, gte, inArray, ne, type SQL } from "drizzle-orm";
import type { Tx } from "@/db";
import { employees, formAssignments, formRequests, formTemplates, shifts } from "@/db/schema";
import { DEFAULT_TZ, ymdIn } from "@/lib/dates";
import { bucketOf, dueFor, formStatus, isTrigger, matchesTarget, occurrences, triggered, type ShiftFact } from "./rules";

export * from "./rules";

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

/**
 * Create the form requests that are due by today for every active assignment (idempotent: one per person per occurrence).
 * Runs when forms pages load, so new people and new recurrences are picked up without a scheduler.
 * Recurring forms only look back 30 days, so a long-running daily checklist doesn't flood new starters.
 */
export async function syncRequests(tx: Tx, tenantId: string, today: string) {
  const assignments = await tx
    .select({ a: formAssignments })
    .from(formAssignments)
    .innerJoin(formTemplates, eq(formTemplates.id, formAssignments.templateId))
    .where(and(eq(formAssignments.active, true), eq(formTemplates.status, "active")));
  if (!assignments.length) return;
  const people = await tx
    .select({
      id: employees.id,
      jobTitle: employees.jobTitle,
      siteId: employees.siteId,
      additionalSiteIds: employees.additionalSiteIds,
      teamId: employees.teamId,
      additionalTeamIds: employees.additionalTeamIds,
      employmentType: employees.employmentType,
    })
    .from(employees)
    .where(ne(employees.status, "inactive"));
  const rows: (typeof formRequests.$inferInsert)[] = [];
  // Roster-triggered assignments look at published shifts; load them once, only if one exists.
  const needShifts = assignments.some(({ a }) => isTrigger(a.trigger) && a.trigger !== "none");
  const shiftFacts: ShiftFact[] = needShifts
    ? (await tx.select({ employeeId: shifts.employeeId, siteId: shifts.siteId, startsAt: shifts.startsAt, endsAt: shifts.endsAt }).from(shifts).where(eq(shifts.status, "published")))
        .filter((s) => s.employeeId)
        .map((s) => ({ employeeId: s.employeeId!, siteId: s.siteId, startYmd: ymdIn(s.startsAt, DEFAULT_TZ), endYmd: ymdIn(s.endsAt, DEFAULT_TZ) }))
    : [];
  for (const { a } of assignments) {
    if (isTrigger(a.trigger) && a.trigger !== "none") {
      const mine = new Set(people.filter((p) => matchesTarget(p, a.target)).map((p) => p.id));
      for (const t of triggered(a.trigger, a, shiftFacts.filter((s) => mine.has(s.employeeId)), today))
        rows.push({ tenantId, templateId: a.templateId, assignmentId: a.id, employeeId: t.employeeId, occurrence: t.occurrence, dueDate: t.dueDate });
      continue;
    }
    const dates = occurrences(a, today).filter((d) => a.recurrence === "once" || d >= addDays(today, -30));
    for (const p of people.filter((p) => matchesTarget(p, a.target))) {
      for (const d of dates) rows.push({ tenantId, templateId: a.templateId, assignmentId: a.id, employeeId: p.id, occurrence: d, dueDate: dueFor(d, a.dueDays) });
    }
  }
  for (let i = 0; i < rows.length; i += 500)
    await tx
      .insert(formRequests)
      .values(rows.slice(i, i + 500))
      .onConflictDoNothing();
}

/** Requests with their template and person, newest first, optionally filtered. */
export async function listRequests(tx: Tx, today: string, f: { employeeId?: string; templateId?: string; since?: string } = {}) {
  const where: SQL[] = [];
  if (f.employeeId) where.push(eq(formRequests.employeeId, f.employeeId));
  if (f.templateId) where.push(eq(formRequests.templateId, f.templateId));
  if (f.since) where.push(gte(formRequests.occurrence, f.since));
  const rows = await tx
    .select({
      r: formRequests,
      name: formTemplates.name,
      category: formTemplates.category,
      requiresApproval: formTemplates.requiresApproval,
      first: employees.firstName,
      last: employees.lastName,
    })
    .from(formRequests)
    .innerJoin(formTemplates, eq(formTemplates.id, formRequests.templateId))
    .innerJoin(employees, eq(employees.id, formRequests.employeeId))
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(formRequests.occurrence), asc(formTemplates.name))
    .limit(500);
  return rows.map(({ r, ...x }) => {
    const status = formStatus(r, today);
    return { ...r, ...x, person: `${x.first} ${x.last}`, status, bucket: bucketOf(status) };
  });
}
export type FormRequestRow = Awaited<ReturnType<typeof listRequests>>[number];

export const summarise = (rows: FormRequestRow[]) => ({
  assigned: rows.filter((r) => r.status !== "cancelled").length,
  completed: rows.filter((r) => r.bucket === "completed").length,
  pending: rows.filter((r) => r.bucket === "pending").length,
  overdue: rows.filter((r) => r.status === "overdue").length,
});

export async function loadRequest(tx: Tx, id: string) {
  const [row] = await tx
    .select({ r: formRequests, t: formTemplates, first: employees.firstName, last: employees.lastName, userId: employees.userId })
    .from(formRequests)
    .innerJoin(formTemplates, eq(formTemplates.id, formRequests.templateId))
    .innerJoin(employees, eq(employees.id, formRequests.employeeId))
    .where(eq(formRequests.id, id));
  return row ?? null;
}

export function listTemplates(tx: Tx, statuses: ("draft" | "active" | "archived")[] = ["draft", "active"]) {
  return tx.select().from(formTemplates).where(inArray(formTemplates.status, statuses)).orderBy(asc(formTemplates.name));
}
