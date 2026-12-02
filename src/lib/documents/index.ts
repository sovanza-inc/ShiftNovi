import "server-only";
import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Tx } from "@/db";
import { documentCategories, documents, documentVersions, users } from "@/db/schema";
import { DEFAULT_CATEGORIES, expiryStatus } from "./rules";

export * from "./rules";

export type Viewer = { role: "admin" | "manager" | "employee"; employeeId: string | null };

/**
 * Who may see a document. Confidential documents (medical, ID) are admin-only, even from managers;
 * people see their own documents when "visible to employee" is on.
 */
export function canView(doc: { confidential: boolean; employeeVisible: boolean; employeeId: string }, v: Viewer) {
  if (v.role === "admin") return true;
  if (v.role === "manager") return !doc.confidential;
  return doc.employeeId === v.employeeId && doc.employeeVisible;
}
export const canEdit = (doc: { confidential: boolean }, v: Viewer) => v.role === "admin" || (v.role === "manager" && !doc.confidential);

/** The workspace's categories, creating the six standard ones the first time. */
export async function ensureCategories(tx: Tx, tenantId: string) {
  let rows = await tx.select().from(documentCategories).orderBy(asc(documentCategories.sortOrder), asc(documentCategories.name));
  if (!rows.length) {
    rows = await tx
      .insert(documentCategories)
      .values(DEFAULT_CATEGORIES.map((name, i) => ({ tenantId, name, builtIn: true, sortOrder: i + 1 })))
      .returning();
  }
  return rows;
}

const latestVersions = (tx: Tx, ids: string[]) =>
  ids.length
    ? tx.select().from(documentVersions).where(inArray(documentVersions.documentId, ids)).orderBy(desc(documentVersions.version))
    : Promise.resolve([] as (typeof documentVersions.$inferSelect)[]);

/** One person's active documents that this viewer may see, with summary counts (D7 cards). */
export async function personDocuments(tx: Tx, tenantId: string, employeeId: string, viewer: Viewer, today: string) {
  const categories = await ensureCategories(tx, tenantId);
  const rows = await tx
    .select()
    .from(documents)
    .where(and(eq(documents.employeeId, employeeId), isNull(documents.archivedAt)))
    .orderBy(asc(documents.expiryDate), asc(documents.name));
  const visible = rows.filter((d) => canView(d, viewer));
  const versions = await latestVersions(
    tx,
    visible.map((d) => d.id),
  );
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const items = visible.map((d) => ({
    ...d,
    category: catName.get(d.categoryId) ?? "Other",
    status: expiryStatus(d.expiryDate, today),
    versions: versions.filter((v) => v.documentId === d.id),
  }));
  return {
    categories,
    items,
    hiddenConfidential: rows.length - visible.length,
    counts: {
      total: items.length,
      expiring: items.filter((d) => d.status === "expiring").length,
      expired: items.filter((d) => d.status === "expired").length,
    },
  };
}
export type PersonDocument = Awaited<ReturnType<typeof personDocuments>>["items"][number];

/** A document with its versions and who verified it. Null when missing or not visible to this viewer. */
export async function loadDocument(tx: Tx, id: string, viewer: Viewer) {
  const [d] = await tx.select().from(documents).where(eq(documents.id, id));
  if (!d || !canView(d, viewer)) return null;
  const versions = await tx.select().from(documentVersions).where(eq(documentVersions.documentId, id)).orderBy(desc(documentVersions.version));
  const [verifier] = d.verifiedBy ? await tx.select({ name: users.name }).from(users).where(eq(users.id, d.verifiedBy)) : [];
  return { ...d, versions, verifiedByName: verifier?.name ?? null };
}

export async function categoryUsage(tx: Tx) {
  return tx.select({ categoryId: documents.categoryId, n: count() }).from(documents).groupBy(documents.categoryId);
}
