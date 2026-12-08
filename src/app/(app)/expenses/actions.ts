"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withTenant } from "@/db";
import { auditLog, expenseClaims } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { decisionError, dollars } from "@/lib/expenses/rules";
import { loadClaim } from "@/lib/expenses";
import { requireModule } from "@/lib/modules";
import { notify } from "@/lib/notifications";

/** Approve or reject a submitted claim. Rejecting needs a reason. The person is notified either way. */
export async function decideClaim(claimId: string, decision: "approved" | "rejected", form: FormData) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "expenses");
  const note = String(form.get("note") ?? "")
    .trim()
    .slice(0, 300);
  const bad = decisionError(decision, note);
  if (bad) redirect(`/expenses/${claimId}?error=note`);
  await withTenant(active.tenantId, async (tx) => {
    const claim = await loadClaim(tx, claimId);
    if (!claim) return;
    const [row] = await tx
      .update(expenseClaims)
      .set({ status: decision, decidedBy: user.id, decidedAt: new Date(), decisionNote: note || null })
      .where(and(eq(expenseClaims.id, claimId), eq(expenseClaims.status, "submitted")))
      .returning({ id: expenseClaims.id });
    if (!row) return;
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: `expense.${decision}`,
      entity: "person",
      entityId: claim.c.employeeId,
      meta: { claimId, amount: dollars(claim.c.amountCents), note: note || undefined },
    });
    await notify(
      tx,
      active.tenantId,
      { employeeIds: [claim.c.employeeId] },
      {
        kind: "approval",
        title: decision === "approved" ? `Expense claim approved: ${dollars(claim.c.amountCents)}` : `Expense claim rejected: ${dollars(claim.c.amountCents)}`,
        detail: note || claim.c.description,
        href: "/me/expenses",
      },
    );
  });
  revalidatePath("/expenses");
  revalidatePath("/me/expenses");
  redirect(`/expenses/${claimId}?decided=${decision}`);
}
