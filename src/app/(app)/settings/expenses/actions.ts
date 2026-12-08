"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, expenseCategories, expenseClaims } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ensureExpenseCategories } from "@/lib/expenses";

/** Admins can add their own expense categories next to the standard ones. */
export async function addExpenseCategory(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const name = String(form.get("name") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 60) return { error: "Use 2 to 60 characters for the category name." };
  return withTenant(active.tenantId, async (tx) => {
    const existing = await ensureExpenseCategories(tx, active.tenantId);
    if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase())) return { error: "That category already exists." };
    await tx.insert(expenseCategories).values({ tenantId: active.tenantId, name });
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.expense_category", entity: "tenant", entityId: active.tenantId, meta: { added: name } });
    revalidatePath("/settings/expenses");
    return { ok: `${name} added.` };
  });
}

/** Custom categories can be removed while no claim uses them. Standard ones stay. */
export async function removeExpenseCategory(id: string) {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    const [inUse] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(expenseClaims)
      .where(eq(expenseClaims.categoryId, id));
    if (inUse.n > 0) return;
    const [gone] = await tx
      .delete(expenseCategories)
      .where(and(eq(expenseCategories.id, id), eq(expenseCategories.builtIn, false)))
      .returning({ name: expenseCategories.name });
    if (gone)
      await tx
        .insert(auditLog)
        .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.expense_category", entity: "tenant", entityId: active.tenantId, meta: { removed: gone.name } });
  });
  revalidatePath("/settings/expenses");
}
