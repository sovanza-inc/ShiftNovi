"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { ActionFormState } from "@/components/ui";
import { type Tx, withTenant } from "@/db";
import { auditLog, documents } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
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
