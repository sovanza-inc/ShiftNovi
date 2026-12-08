"use server";

import { desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionFormState } from "@/components/ui";
import { type Tx, withTenant } from "@/db";
import { auditLog, documentCategories, documents, documentVersions, employees, files } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { canEdit, checkUpload, type Viewer } from "@/lib/documents";
import { notify } from "@/lib/notifications";

export type DocFormState = { error?: string; fieldErrors?: Record<string, string> };

const dateOrNull = z
  .string()
  .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Choose a date.")
  .transform((s) => s || null);

const detailsSchema = z.object({
  name: z.string().trim().min(2, "Enter the document name.").max(160),
  categoryId: z.string().uuid("Choose a category."),
  docType: z.string().trim().max(80),
  number: z.string().trim().max(80),
  issuer: z.string().trim().max(120),
  issueDate: dateOrNull,
  expiryDate: dateOrNull,
  notes: z.string().trim().max(2000),
});

/** Store an uploaded document file after checking its type and content. */
async function storeFile(tx: Tx, tenantId: string, userId: string, file: File) {
  const buf = Buffer.from(await file.arrayBuffer());
  const ok = checkUpload(file.name, file.size, new Uint8Array(buf.subarray(0, 16)));
  if ("error" in ok) return ok;
  const [row] = await tx.insert(files).values({ tenantId, kind: "document", mime: ok.mime, size: file.size, data: buf, createdBy: userId }).returning({ id: files.id });
  return { fileId: row.id, mime: ok.mime, filename: file.name.slice(0, 200), size: file.size };
}

const back = (employeeId: string, extra = "") => `/people/${employeeId}/documents${extra}`;

type Flags = { confidential: boolean; employeeVisible: boolean; needsVerification: boolean; needsSignature: boolean; needsAck: boolean };
type Created = { error: string; fieldErrors?: Record<string, string> } | { ok: string };

/** Shared by single and bulk upload: validate, store the file, create the document and its first version, audit and notify. */
async function createDocument(employeeId: string, form: FormData): Promise<Created> {
  const { user, active } = await requireRole("manager");
  const parsed = detailsSchema.safeParse(Object.fromEntries(form));
  const file = form.get("file");
  const fieldErrors: Record<string, string> = {};
  if (!parsed.success) for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
  if (!(file instanceof File) || file.size === 0) fieldErrors.file = "Choose a file to upload.";
  if (Object.keys(fieldErrors).length || !parsed.success) return { error: "Check the highlighted fields.", fieldErrors };
  const v = parsed.data;
  if (v.issueDate && v.expiryDate && v.expiryDate < v.issueDate) return { error: "Check the highlighted fields.", fieldErrors: { expiryDate: "Expiry can't be before the issue date." } };
  const flag = (k: string) => form.get(k) === "on";
  const flags: Flags = {
    confidential: flag("confidential"),
    employeeVisible: flag("employeeVisible"),
    needsVerification: flag("needsVerification"),
    needsSignature: flag("needsSignature"),
    needsAck: flag("needsAck"),
  };
  if (flags.confidential && active.role !== "admin") return { error: "Only workspace admins can add confidential documents." };

  return withTenant(active.tenantId, async (tx): Promise<Created> => {
    const [person] = await tx.select({ id: employees.id }).from(employees).where(eq(employees.id, employeeId));
    const [cat] = await tx.select({ id: documentCategories.id }).from(documentCategories).where(eq(documentCategories.id, v.categoryId));
    if (!person || !cat) return { error: "That person or category no longer exists." };
    const stored = await storeFile(tx, active.tenantId, user.id, file as File);
    if ("error" in stored) return { error: stored.error, fieldErrors: { file: stored.error } };
    const [doc] = await tx
      .insert(documents)
      .values({
        tenantId: active.tenantId,
        employeeId,
        categoryId: v.categoryId,
        name: v.name,
        docType: v.docType || null,
        number: v.number || null,
        issuer: v.issuer || null,
        issueDate: v.issueDate,
        expiryDate: v.expiryDate,
        notes: v.notes || null,
        confidential: flags.confidential,
        employeeVisible: flags.employeeVisible,
        verification: flags.needsVerification ? "pending" : "not_required",
        needsSignature: flags.employeeVisible && flags.needsSignature,
        needsAck: flags.employeeVisible && flags.needsAck,
        createdBy: user.id,
      })
      .returning();
    await tx
      .insert(documentVersions)
      .values({ tenantId: active.tenantId, documentId: doc.id, version: 1, fileId: stored.fileId, filename: stored.filename, mime: stored.mime, size: stored.size, uploadedBy: user.id });
    await tx
      .insert(auditLog)
      .values({
        tenantId: active.tenantId,
        actorUserId: user.id,
        action: "document.add",
        entity: "person",
        entityId: employeeId,
        meta: { document: doc.name, documentId: doc.id, confidential: flags.confidential, bulk: form.get("bulk") === "1" || undefined },
      });
    if (doc.needsSignature || doc.needsAck) {
      await notify(
        tx,
        active.tenantId,
        { employeeIds: [employeeId] },
        {
          kind: "account",
          title: `${doc.name} needs your ${doc.needsSignature ? "signature" : "acknowledgement"}`,
          href: "/me/documents",
        },
      );
    }
    return { ok: doc.id };
  });
}

/** D7 "Add Document": details, file, flags. Confidential documents need an admin. */
export async function addDocument(employeeId: string, _prev: DocFormState, form: FormData): Promise<DocFormState> {
  const result = await createDocument(employeeId, form);
  if ("error" in result) return result;
  revalidatePath(back(employeeId));
  redirect(back(employeeId, `?doc=${result.ok}&added=1`));
}

export type BulkItemResult = { ok: true; id: string } | { ok: false; error: string };

/**
 * D7 bulk upload: one call per file so each stays under the request size limit and a bad file doesn't lose the rest.
 * The client sends the shared options (category, access, actions) with each file's own name and expiry date.
 */
export async function addBulkDocument(employeeId: string, form: FormData): Promise<BulkItemResult> {
  form.set("bulk", "1");
  // Bulk rows only carry a name, category and expiry; the optional detail fields default to empty.
  for (const k of ["docType", "number", "issuer", "issueDate", "notes"]) if (!form.has(k)) form.set(k, "");
  const result = await createDocument(employeeId, form);
  if ("error" in result) return { ok: false, error: result.fieldErrors ? Object.values(result.fieldErrors)[0] : result.error };
  revalidatePath(back(employeeId));
  return { ok: true, id: result.ok };
}

async function withEditableDoc<T>(docId: string, fn: (tx: Tx, doc: typeof documents.$inferSelect, ctx: { userId: string; tenantId: string }) => Promise<T>) {
  const { user, active } = await requireRole("manager");
  const viewer: Viewer = { role: active.role, employeeId: null };
  return withTenant(active.tenantId, async (tx) => {
    const [doc] = await tx.select().from(documents).where(eq(documents.id, docId));
    if (!doc || !canEdit(doc, viewer)) return { error: "You can't change that document." } as const;
    return fn(tx, doc, { userId: user.id, tenantId: active.tenantId });
  });
}

/** A new version replaces the file; signatures, acknowledgements and verification start again. */
export async function uploadVersion(docId: string, _prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file to upload." };
  const expiry = dateOrNull.safeParse(String(form.get("expiryDate") ?? ""));
  if (!expiry.success) return { error: "Choose a valid expiry date." };
  const r = await withEditableDoc(docId, async (tx, doc, { userId, tenantId }) => {
    const stored = await storeFile(tx, tenantId, userId, file);
    if ("error" in stored) return { error: stored.error };
    const [last] = await tx.select({ v: documentVersions.version }).from(documentVersions).where(eq(documentVersions.documentId, docId)).orderBy(desc(documentVersions.version)).limit(1);
    const version = (last?.v ?? 0) + 1;
    await tx.insert(documentVersions).values({ tenantId, documentId: docId, version, fileId: stored.fileId, filename: stored.filename, mime: stored.mime, size: stored.size, uploadedBy: userId });
    const expiryChanged = expiry.data !== null && expiry.data !== doc.expiryDate;
    await tx
      .update(documents)
      .set({
        updatedAt: new Date(),
        ...(expiryChanged ? { expiryDate: expiry.data, remindersSent: [] } : {}),
        ...(doc.verification !== "not_required" ? { verification: "pending" as const, verifiedBy: null, verifiedAt: null, rejectReason: null } : {}),
        signedAt: null,
        signedName: null,
        acknowledgedAt: null,
      })
      .where(eq(documents.id, docId));
    await tx
      .insert(auditLog)
      .values({ tenantId, actorUserId: userId, action: "document.version", entity: "person", entityId: doc.employeeId, meta: { document: doc.name, documentId: docId, version } });
    return { ok: `Version ${version} uploaded.`, employeeId: doc.employeeId };
  });
  if ("error" in r) return { error: r.error };
  revalidatePath(back(r.employeeId));
  return { ok: r.ok };
}

/** Verification is tracked separately from expiry and signature (D7). Rejection needs a reason. */
export async function verifyDocument(docId: string, decision: "verified" | "rejected", form: FormData) {
  const reason = String(form.get("reason") ?? "").trim();
  const r = await withEditableDoc(docId, async (tx, doc, { userId, tenantId }) => {
    if (decision === "rejected" && reason.length < 3) return { error: "reason", employeeId: doc.employeeId } as const;
    await tx
      .update(documents)
      .set({ verification: decision, verifiedBy: userId, verifiedAt: new Date(), rejectReason: decision === "rejected" ? reason : null, updatedAt: new Date() })
      .where(eq(documents.id, docId));
    await tx.insert(auditLog).values({
      tenantId,
      actorUserId: userId,
      action: `document.${decision === "verified" ? "verify" : "reject"}`,
      entity: "person",
      entityId: doc.employeeId,
      meta: { document: doc.name, documentId: docId, reason: reason || undefined },
    });
    return { employeeId: doc.employeeId } as const;
  });
  if (!("employeeId" in r)) redirect("/people");
  revalidatePath(back(r.employeeId));
  redirect(back(r.employeeId, `?doc=${docId}${"error" in r ? "&reject=1&error=reason" : ""}`));
}

/** Archive rather than delete: documents stay for audit and can be found in the history. */
export async function archiveDocument(docId: string) {
  const r = await withEditableDoc(docId, async (tx, doc, { userId, tenantId }) => {
    await tx.update(documents).set({ archivedAt: new Date() }).where(eq(documents.id, docId));
    await tx.insert(auditLog).values({ tenantId, actorUserId: userId, action: "document.archive", entity: "person", entityId: doc.employeeId, meta: { document: doc.name, documentId: docId } });
    return { employeeId: doc.employeeId };
  });
  if (!("employeeId" in r)) redirect("/people");
  revalidatePath(back(r.employeeId));
  redirect(back(r.employeeId, "?archived=1"));
}
