import "server-only";
import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Tx } from "@/db";
import { documentCategories, documentRequests, documents, documentVersions, files, users } from "@/db/schema";
import { checkUpload, DEFAULT_CATEGORIES, expiryStatus } from "./rules";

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

/** Open and recent document requests for one person (newest first), with the category name. */
export async function personRequests(tx: Tx, employeeId: string, opts: { includeClosed?: boolean } = {}) {
  const rows = await tx
    .select({ r: documentRequests, category: documentCategories.name })
    .from(documentRequests)
    .innerJoin(documentCategories, eq(documentCategories.id, documentRequests.categoryId))
    .where(opts.includeClosed ? eq(documentRequests.employeeId, employeeId) : and(eq(documentRequests.employeeId, employeeId), inArray(documentRequests.status, ["requested", "uploaded", "rejected"])))
    .orderBy(desc(documentRequests.createdAt));
  return rows.map((x) => ({ ...x.r, category: x.category }));
}
export type PersonRequest = Awaited<ReturnType<typeof personRequests>>[number];

/** Store an uploaded document file after checking its type and content. */
export async function storeDocumentFile(tx: Tx, tenantId: string, userId: string, file: File) {
  const buf = Buffer.from(await file.arrayBuffer());
  const ok = checkUpload(file.name, file.size, new Uint8Array(buf.subarray(0, 16)));
  if ("error" in ok) return ok;
  const [row] = await tx.insert(files).values({ tenantId, kind: "document", mime: ok.mime, size: file.size, data: buf, createdBy: userId }).returning({ id: files.id });
  return { fileId: row.id, mime: ok.mime, filename: file.name.slice(0, 200), size: file.size };
}
