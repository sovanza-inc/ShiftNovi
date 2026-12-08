import "server-only";
import { and, asc, inArray, isNull } from "drizzle-orm";
import type { Tx } from "@/db";
import { documentRequirements, documents, sites } from "@/db/schema";
import { DEFAULT_TZ, ymdIn } from "@/lib/dates";
import { type DocFact, type Issue, type Requirement, unmetRequirements } from "./requirements";

export * from "./requirements";

export async function loadRequirements(tx: Tx): Promise<Requirement[]> {
  const rows = await tx.select().from(documentRequirements).orderBy(asc(documentRequirements.createdAt));
  return rows.map((r) => ({ id: r.id, name: r.name, categoryId: r.categoryId, docType: r.docType, scope: r.scope, siteId: r.siteId, role: r.role, mode: r.mode }));
}

async function docsFor(tx: Tx, employeeIds: string[]) {
  const by = new Map<string, DocFact[]>();
  if (!employeeIds.length) return by;
  const rows = await tx
    .select({
      employeeId: documents.employeeId,
      categoryId: documents.categoryId,
      name: documents.name,
      docType: documents.docType,
      expiryDate: documents.expiryDate,
      verification: documents.verification,
    })
    .from(documents)
    .where(and(inArray(documents.employeeId, employeeIds), isNull(documents.archivedAt)));
  for (const r of rows) by.set(r.employeeId, [...(by.get(r.employeeId) ?? []), r]);
  return by;
}

/** Issues for one person doing one duty on one day: used when a shift is saved or claimed. */
export async function assignmentIssues(tx: Tx, employeeId: string, duty: { siteId: string; role: string | null; day: string }): Promise<Issue[]> {
  const reqs = await loadRequirements(tx);
  if (!reqs.length) return [];
  const docs = await docsFor(tx, [employeeId]);
  return unmetRequirements(reqs, docs.get(employeeId) ?? [], duty);
}

/** Issues per assigned shift (shift id → issues), for the roster grid and the publish check. Shifts with none are left out. */
export async function shiftIssues(tx: Tx, shifts: { id: string; employeeId: string | null; siteId: string; role: string | null; startsAt: Date }[]): Promise<Map<string, Issue[]>> {
  const out = new Map<string, Issue[]>();
  const assigned = shifts.filter((s) => s.employeeId);
  if (!assigned.length) return out;
  const reqs = await loadRequirements(tx);
  if (!reqs.length) return out;
  const [docs, siteRows] = await Promise.all([docsFor(tx, [...new Set(assigned.map((s) => s.employeeId!))]), tx.select({ id: sites.id, tz: sites.timezone }).from(sites)]);
  const tz = new Map(siteRows.map((s) => [s.id, s.tz]));
  for (const s of assigned) {
    const issues = unmetRequirements(reqs, docs.get(s.employeeId!) ?? [], { siteId: s.siteId, role: s.role, day: ymdIn(s.startsAt, tz.get(s.siteId) ?? DEFAULT_TZ) });
    if (issues.length) out.set(s.id, issues);
  }
  return out;
}
