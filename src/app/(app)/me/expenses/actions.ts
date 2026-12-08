"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, expenseAttachments, expenseCategories, expenseClaims } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { storeDocumentFile } from "@/lib/documents";
import { dollars, isDuplicate, MAX_RECEIPTS, parseClaim } from "@/lib/expenses/rules";
import { requireModule } from "@/lib/modules";
import { notify } from "@/lib/notifications";
import { myEmployee } from "@/lib/people/employee";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Submit an expense claim, with receipts, for a manager to approve. */
export async function submitClaim(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "expenses");
  const parsed = parseClaim(
    { categoryId: str(form, "categoryId"), amount: str(form, "amount"), spentOn: str(form, "spentOn"), merchant: str(form, "merchant"), description: str(form, "description") },
    ymdIn(new Date()),
  );
  if ("errors" in parsed) return { error: Object.values(parsed.errors)[0] };
  const v = parsed.value;
  const receipts = form.getAll("receipt").filter((f): f is File => f instanceof File && f.size > 0);
  if (receipts.length > MAX_RECEIPTS) return { error: `Attach up to ${MAX_RECEIPTS} receipts.` };

  return withTenant(active.tenantId, async (tx): Promise<ActionFormState> => {
    const me = await myEmployee(tx, user.id);
    if (!me) return { error: "Your login isn't linked to an employee record yet." };
    const [cat] = await tx.select({ id: expenseCategories.id, name: expenseCategories.name }).from(expenseCategories).where(eq(expenseCategories.id, v.categoryId));
    if (!cat) return { error: "That category no longer exists." };
    const earlier = await tx
      .select({ employeeId: expenseClaims.employeeId, categoryId: expenseClaims.categoryId, amountCents: expenseClaims.amountCents, spentOn: expenseClaims.spentOn, status: expenseClaims.status })
      .from(expenseClaims)
      .where(and(eq(expenseClaims.employeeId, me.e.id), eq(expenseClaims.spentOn, v.spentOn)));
    if (isDuplicate({ employeeId: me.e.id, categoryId: v.categoryId, amountCents: v.amountCents, spentOn: v.spentOn }, earlier))
      return { error: "You've already claimed this amount for that category and date." };

    const stored = [];
    for (const f of receipts) {
      const s = await storeDocumentFile(tx, active.tenantId, user.id, f);
      if ("error" in s) return { error: `${f.name}: ${s.error}` };
      stored.push(s);
    }
    const [claim] = await tx
      .insert(expenseClaims)
      .values({ tenantId: active.tenantId, employeeId: me.e.id, categoryId: v.categoryId, amountCents: v.amountCents, spentOn: v.spentOn, merchant: v.merchant || null, description: v.description })
      .returning({ id: expenseClaims.id });
    if (stored.length) await tx.insert(expenseAttachments).values(stored.map((s) => ({ tenantId: active.tenantId, claimId: claim.id, fileId: s.fileId, name: s.filename })));
    await tx
      .insert(auditLog)
      .values({
        tenantId: active.tenantId,
        actorUserId: user.id,
        action: "expense.submit",
        entity: "person",
        entityId: me.e.id,
        meta: { claimId: claim.id, amount: dollars(v.amountCents), category: cat.name, receipts: stored.length },
      });
    await notify(
      tx,
      active.tenantId,
      { roles: ["manager", "admin"] },
      { kind: "approval", title: `Expense claim from ${me.e.firstName} ${me.e.lastName}`, detail: `${dollars(v.amountCents)} · ${cat.name}`, href: `/expenses/${claim.id}`, exceptUserId: user.id },
    );
    revalidatePath("/me/expenses");
    revalidatePath("/expenses");
    return { ok: `Claim for ${dollars(v.amountCents)} submitted.` };
  });
}

/** Take back a claim that hasn't been decided yet. */
export async function withdrawClaim(claimId: string) {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "expenses");
  await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return;
    const [row] = await tx
      .update(expenseClaims)
      .set({ status: "withdrawn" })
      .where(and(eq(expenseClaims.id, claimId), eq(expenseClaims.employeeId, me.e.id), eq(expenseClaims.status, "submitted")))
      .returning({ id: expenseClaims.id });
    if (row) await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "expense.withdraw", entity: "person", entityId: me.e.id, meta: { claimId } });
  });
  revalidatePath("/me/expenses");
  revalidatePath("/expenses");
}
