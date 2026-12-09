"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withTenant } from "@/db";
import { auditLog, productionRecords } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { dollars } from "@/lib/expenses/rules";
import { requireModule } from "@/lib/modules";
import { notify } from "@/lib/notifications";
import { decisionError, loadRecord, qtyText } from "@/lib/production";

/** Approve or reject a submitted record. Rejecting needs a reason. The person is notified either way. */
export async function decideRecord(recordId: string, decision: "approved" | "rejected", form: FormData) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "production");
  const note = String(form.get("note") ?? "")
    .trim()
    .slice(0, 300);
  if (decisionError(decision, note)) redirect(`/production/${recordId}?error=note`);
  await withTenant(active.tenantId, async (tx) => {
    const rec = await loadRecord(tx, recordId);
    if (!rec) return;
    const r = rec.r;
    const [row] = await tx
      .update(productionRecords)
      .set({ status: decision, decidedBy: user.id, decidedAt: new Date(), decisionNote: note || null, updatedAt: new Date() })
      .where(and(eq(productionRecords.id, recordId), eq(productionRecords.status, "submitted")))
      .returning({ id: productionRecords.id });
    if (!row) return;
    const what = `${qtyText(r.quantityHundredths)} ${rec.unit} · ${rec.activity}`;
    await tx
      .insert(auditLog)
      .values({
        tenantId: active.tenantId,
        actorUserId: user.id,
        action: `production.${decision}`,
        entity: "person",
        entityId: r.employeeId,
        meta: { recordId, what, amount: dollars(r.amountCents), note: note || undefined },
      });
    await notify(
      tx,
      active.tenantId,
      { employeeIds: [r.employeeId] },
      { kind: "approval", title: `Production ${decision === "approved" ? "approved" : "rejected"}: ${what}`, detail: note || undefined, href: "/me/production" },
    );
  });
  revalidatePath("/production");
  revalidatePath("/me/production");
  redirect(`/production/${recordId}?decided=${decision}`);
}
