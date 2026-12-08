"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionFormState } from "@/components/ui";
import { type Tx, withTenant } from "@/db";
import { auditLog, documentCategories, documentRequests, documents, employees } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { notify } from "@/lib/notifications";

const requestSchema = z.object({
  name: z.string().trim().min(2, "Enter what you need.").max(160),
  categoryId: z.string().uuid("Choose a category."),
  instructions: z.string().trim().max(1000),
  dueDate: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Choose a valid due date.")
    .transform((s) => s || null),
});

const back = (employeeId: string) => `/people/${employeeId}/documents`;

/** D7 "Document requests": ask a person to upload a document. They're notified and see it in My documents. */
export async function requestDocument(employeeId: string, _prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("manager");
  const parsed = requestSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const r = await withTenant(active.tenantId, async (tx) => {
    const [person] = await tx.select({ id: employees.id }).from(employees).where(eq(employees.id, employeeId));
    const [cat] = await tx.select({ id: documentCategories.id }).from(documentCategories).where(eq(documentCategories.id, v.categoryId));
    if (!person || !cat) return { error: "That person or category no longer exists." };
    const [req] = await tx
      .insert(documentRequests)
      .values({ tenantId: active.tenantId, employeeId, categoryId: v.categoryId, name: v.name, instructions: v.instructions || null, dueDate: v.dueDate, requestedBy: user.id })
      .returning({ id: documentRequests.id });
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: "document.request", entity: "person", entityId: employeeId, meta: { document: v.name, requestId: req.id } });
    await notify(tx, active.tenantId, { employeeIds: [employeeId] }, { kind: "account", title: `Please upload: ${v.name}`, detail: v.instructions || undefined, href: "/me/documents" });
    return { ok: "Request sent." };
  });
  revalidatePath(back(employeeId));
  return r;
}

async function withRequest<T>(requestId: string, fn: (tx: Tx, req: typeof documentRequests.$inferSelect, ctx: { userId: string; tenantId: string }) => Promise<T>) {
  const { user, active } = await requireRole("manager");
  return withTenant(active.tenantId, async (tx) => {
    const [req] = await tx.select().from(documentRequests).where(eq(documentRequests.id, requestId));
    if (!req) return { error: "That request no longer exists." } as const;
    return fn(tx, req, { userId: user.id, tenantId: active.tenantId });
  });
}

/** Accept (marks the uploaded document verified) or reject (needs a reason; the person re-uploads). */
export async function decideRequest(requestId: string, decision: "accepted" | "rejected", form: FormData) {
  const reason = String(form.get("reason") ?? "").trim();
  const r = await withRequest(requestId, async (tx, req, { userId, tenantId }) => {
    if (req.status !== "uploaded") return { employeeId: req.employeeId };
    if (decision === "rejected" && reason.length < 3) return { employeeId: req.employeeId };
    await tx
      .update(documentRequests)
      .set({ status: decision, rejectReason: decision === "rejected" ? reason : null, decidedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(documentRequests.id, requestId), eq(documentRequests.status, "uploaded")));
    if (req.documentId) {
      await tx
        .update(documents)
        .set({
          verification: decision === "accepted" ? "verified" : "rejected",
          verifiedBy: userId,
          verifiedAt: new Date(),
          rejectReason: decision === "rejected" ? reason : null,
          updatedAt: new Date(),
        })
        .where(eq(documents.id, req.documentId));
    }
    await tx
      .insert(auditLog)
      .values({
        tenantId,
        actorUserId: userId,
        action: `document.request.${decision}`,
        entity: "person",
        entityId: req.employeeId,
        meta: { document: req.name, requestId, reason: reason || undefined },
      });
    await notify(
      tx,
      tenantId,
      { employeeIds: [req.employeeId] },
      {
        kind: "account",
        title: decision === "accepted" ? `${req.name} was accepted` : `${req.name} was rejected`,
        detail: decision === "rejected" ? reason : undefined,
        href: "/me/documents",
      },
    );
    return { employeeId: req.employeeId };
  });
  if ("employeeId" in r) revalidatePath(back(r.employeeId));
}

export async function cancelRequest(requestId: string) {
  const r = await withRequest(requestId, async (tx, req, { userId, tenantId }) => {
    if (req.status === "accepted" || req.status === "cancelled") return { employeeId: req.employeeId };
    await tx.update(documentRequests).set({ status: "cancelled", decidedAt: new Date(), updatedAt: new Date() }).where(eq(documentRequests.id, requestId));
    await tx.insert(auditLog).values({ tenantId, actorUserId: userId, action: "document.request.cancel", entity: "person", entityId: req.employeeId, meta: { document: req.name, requestId } });
    return { employeeId: req.employeeId };
  });
  if ("employeeId" in r) revalidatePath(back(r.employeeId));
}
