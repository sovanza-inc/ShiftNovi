"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withTenant } from "@/db";
import { auditLog, formRequests, formTemplates } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { requireModule } from "@/lib/modules";
import { ymdIn } from "@/lib/dates";
import { canFill, formStatus, validateAnswers } from "@/lib/forms";
import { readAnswers } from "@/lib/forms/answers";
import { notify } from "@/lib/notifications";
import { myEmployee } from "@/lib/people/employee";

export type FillState = { error?: string; errors?: Record<string, string>; ok?: string };

/** Save a draft or submit (§18: save drafts, submit, correct and resubmit). Only the person's own, still-open request. */
export async function saveForm(requestId: string, _prev: FillState, form: FormData): Promise<FillState> {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "forms");
  const submit = form.get("intent") === "submit";
  const today = ymdIn(new Date());
  const result = await withTenant(active.tenantId, async (tx): Promise<FillState | { done: true }> => {
    const me = await myEmployee(tx, user.id);
    if (!me) return { error: "Your login isn't linked to an employee record yet." };
    const [row] = await tx
      .select({ r: formRequests, t: formTemplates })
      .from(formRequests)
      .innerJoin(formTemplates, eq(formTemplates.id, formRequests.templateId))
      .where(and(eq(formRequests.id, requestId), eq(formRequests.employeeId, me.e.id)));
    if (!row) return { error: "That form isn't available." };
    if (!canFill(formStatus(row.r, today))) return { error: "This form has already been submitted." };
    const fields = row.t.fields;
    const { answers, fileErrors } = await readAnswers(tx, { tenantId: active.tenantId, userId: user.id }, fields, form, row.r.answers);
    if (Object.keys(fileErrors).length) return { error: "Check the highlighted questions.", errors: fileErrors };
    if (!submit) {
      await tx.update(formRequests).set({ answers, status: "in_progress", draftSavedAt: new Date() }).where(eq(formRequests.id, requestId));
      return { ok: "Draft saved." };
    }
    const errors = validateAnswers(fields, answers);
    if (Object.keys(errors).length) {
      await tx.update(formRequests).set({ answers, status: "in_progress", draftSavedAt: new Date() }).where(eq(formRequests.id, requestId));
      return { error: "Answer the highlighted questions, then submit again.", errors };
    }
    await tx
      .update(formRequests)
      .set({
        answers,
        fieldsSnapshot: fields,
        status: "submitted",
        submittedAt: new Date(),
        review: row.t.requiresApproval ? "pending" : "not_required",
        reviewedBy: null,
        reviewedAt: null,
      })
      .where(eq(formRequests.id, requestId));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "form.submit", entity: "person", entityId: me.e.id, meta: { form: row.t.name, requestId } });
    if (row.t.requiresApproval || row.t.onDemand) {
      await notify(
        tx,
        active.tenantId,
        { roles: ["admin", "manager"] },
        {
          kind: "approval",
          title: `${me.e.firstName} ${me.e.lastName} submitted ${row.t.name}`,
          detail: row.t.requiresApproval ? "Waiting for review." : undefined,
          href: `/forms/submissions/${requestId}`,
          exceptUserId: user.id,
        },
      );
    }
    return { done: true };
  });
  if ("done" in result) {
    revalidatePath("/me/forms");
    redirect("/me/forms?submitted=1");
  }
  return result;
}

/** On-demand forms (incident and hazard reports) can be started at any time without an assignment (§17). */
export async function startOnDemand(templateId: string) {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "forms");
  const id = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    const [t] = await tx
      .select({ id: formTemplates.id })
      .from(formTemplates)
      .where(and(eq(formTemplates.id, templateId), eq(formTemplates.onDemand, true), eq(formTemplates.status, "active")));
    if (!me || !t) return null;
    const [r] = await tx
      .insert(formRequests)
      .values({ tenantId: active.tenantId, templateId, employeeId: me.e.id, occurrence: ymdIn(new Date()) })
      .returning({ id: formRequests.id });
    return r.id;
  });
  redirect(id ? `/me/forms/${id}` : "/me/forms");
}
