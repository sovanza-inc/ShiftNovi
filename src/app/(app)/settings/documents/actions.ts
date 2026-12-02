"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, documentCategories, documents } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ensureCategories } from "@/lib/documents";

/** D7: admins can add their own document categories next to the six standard ones. */
export async function addCategory(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const name = String(form.get("name") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 60) return { error: "Use 2 to 60 characters for the category name." };
  return withTenant(active.tenantId, async (tx) => {
    const existing = await ensureCategories(tx, active.tenantId);
    if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase())) return { error: "That category already exists." };
    await tx.insert(documentCategories).values({ tenantId: active.tenantId, name });
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.document_category", entity: "tenant", entityId: active.tenantId, meta: { added: name } });
    revalidatePath("/settings/documents");
    return { ok: `${name} added.` };
  });
}

/** Custom categories can be removed while no document uses them. Standard ones stay. */
export async function removeCategory(id: string) {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    const [inUse] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(documents)
      .where(eq(documents.categoryId, id));
    if (inUse.n > 0) return;
    const [gone] = await tx
      .delete(documentCategories)
      .where(and(eq(documentCategories.id, id), eq(documentCategories.builtIn, false)))
      .returning({ name: documentCategories.name });
    if (gone)
      await tx
        .insert(auditLog)
        .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.document_category", entity: "tenant", entityId: active.tenantId, meta: { removed: gone.name } });
  });
  revalidatePath("/settings/documents");
}
