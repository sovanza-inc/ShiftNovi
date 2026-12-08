"use server";

import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { ActionFormState } from "@/components/ui";
import { type Tx, withTenant } from "@/db";
import { auditLog, documentRequests, documents, documentVersions } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { storeDocumentFile } from "@/lib/documents";
import { notify } from "@/lib/notifications";
import { myEmployee } from "@/lib/people/employee";

type Ctx = { userId: string; tenantId: string; fullName: string };

/** The signed-in person's own, visible, active document. */
async function ownDocument<T>(docId: string, fn: (tx: Tx, doc: typeof documents.$inferSelect, ctx: Ctx) => Promise<T>): Promise<T | { error: string }> {
  const { user, active } = await requireRole("employee");
  return withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return { error: "Your login isn't linked to an employee record yet." };
    const [doc] = await tx
      .select()
      .from(documents)
      .where(and(eq(documents.id, docId), eq(documents.employeeId, me.e.id), eq(documents.employeeVisible, true), isNull(documents.archivedAt)));
    if (!doc) return { error: "That document isn't available." };
    return fn(tx, doc, { userId: user.id, tenantId: active.tenantId, fullName: `${me.e.firstName} ${me.e.lastName}` });
  });
}

export async function acknowledgeDocument(docId: string) {
  await ownDocument(docId, async (tx, doc, { userId, tenantId }) => {
    if (!doc.needsAck || doc.acknowledgedAt) return;
    await tx.update(documents).set({ acknowledgedAt: new Date() }).where(eq(documents.id, docId));
    await tx.insert(auditLog).values({ tenantId, actorUserId: userId, action: "document.acknowledge", entity: "person", entityId: doc.employeeId, meta: { document: doc.name, documentId: docId } });
  });
  revalidatePath("/me/documents");
}

/**
 * Electronic signature: the person types their full name and agrees. The audit record keeps the name, time
 * and browser, so the signature can be evidenced later.
 */
export async function signDocument(docId: string, _prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const typed = String(form.get("signature") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (form.get("agree") !== "on") return { error: "Tick the box to confirm you agree to sign electronically." };
  const ua = (await headers()).get("user-agent")?.slice(0, 200) ?? null;
  const r = await ownDocument(docId, async (tx, doc, { userId, tenantId, fullName }): Promise<ActionFormState> => {
    if (!doc.needsSignature) return { error: "This document doesn't need a signature." };
    if (doc.signedAt) return { ok: "Already signed." };
    if (typed.toLowerCase() !== fullName.toLowerCase()) return { error: `Type your full name exactly as “${fullName}”.` };
    await tx.update(documents).set({ signedName: typed, signedAt: new Date() }).where(eq(documents.id, docId));
    await tx.insert(auditLog).values({
      tenantId,
      actorUserId: userId,
      action: "document.sign",
      entity: "person",
      entityId: doc.employeeId,
      meta: { document: doc.name, documentId: docId, signedName: typed, userAgent: ua },
    });
    return { ok: "Signed. Thank you." };
  });
  revalidatePath("/me/documents");
  return r;
}

/**
 * Staff upload for a document request. The file becomes a normal document (visible to the person, verification
 * pending). After a rejection the new file is added as the next version of the same document.
 */
export async function uploadRequested(requestId: string, _prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file to upload." };
  const { user, active } = await requireRole("employee");
  const r = await withTenant(active.tenantId, async (tx): Promise<ActionFormState> => {
    const me = await myEmployee(tx, user.id);
    if (!me) return { error: "Your login isn't linked to an employee record yet." };
    const [req] = await tx
      .select()
      .from(documentRequests)
      .where(and(eq(documentRequests.id, requestId), eq(documentRequests.employeeId, me.e.id), inArray(documentRequests.status, ["requested", "rejected"])));
    if (!req) return { error: "That request is no longer open." };
    const stored = await storeDocumentFile(tx, active.tenantId, user.id, file);
    if ("error" in stored) return { error: stored.error };
    let docId = req.documentId;
    let version = 1;
    if (docId) {
      const [last] = await tx.select({ v: documentVersions.version }).from(documentVersions).where(eq(documentVersions.documentId, docId)).orderBy(desc(documentVersions.version)).limit(1);
      version = (last?.v ?? 0) + 1;
      await tx.update(documents).set({ verification: "pending", verifiedBy: null, verifiedAt: null, rejectReason: null, updatedAt: new Date() }).where(eq(documents.id, docId));
    } else {
      const [doc] = await tx
        .insert(documents)
        .values({ tenantId: active.tenantId, employeeId: me.e.id, categoryId: req.categoryId, name: req.name, verification: "pending", employeeVisible: true, createdBy: user.id })
        .returning({ id: documents.id });
      docId = doc.id;
    }
    await tx
      .insert(documentVersions)
      .values({ tenantId: active.tenantId, documentId: docId, version, fileId: stored.fileId, filename: stored.filename, mime: stored.mime, size: stored.size, uploadedBy: user.id });
    await tx
      .update(documentRequests)
      .set({ status: "uploaded", documentId: docId, rejectReason: null, uploadedAt: new Date(), decidedAt: null, updatedAt: new Date() })
      .where(eq(documentRequests.id, requestId));
    await tx
      .insert(auditLog)
      .values({
        tenantId: active.tenantId,
        actorUserId: user.id,
        action: "document.request.upload",
        entity: "person",
        entityId: me.e.id,
        meta: { document: req.name, requestId, documentId: docId, version },
      });
    if (req.requestedBy) {
      await notify(tx, active.tenantId, { userIds: [req.requestedBy] }, { kind: "account", title: `${me.e.firstName} ${me.e.lastName} uploaded ${req.name}`, href: `/people/${me.e.id}/documents` });
    }
    return { ok: "Uploaded. Your manager will review it." };
  });
  revalidatePath("/me/documents");
  return r;
}
