"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, formAssignments, formRequests, formTemplates, type FormField } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { requireModule } from "@/lib/modules";
import { ymdIn } from "@/lib/dates";
import { decideReview, FIELD_TYPES, syncRequests, TRIGGERS, validateTemplate } from "@/lib/forms";
import { notify } from "@/lib/notifications";

export type TemplateState = { error?: string };

const fieldSchema = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/),
  type: z.enum(Object.keys(FIELD_TYPES) as [keyof typeof FIELD_TYPES, ...(keyof typeof FIELD_TYPES)[]]),
  label: z.string().trim().max(200),
  required: z.boolean(),
  help: z.string().trim().max(300).optional(),
  options: z.array(z.string().trim().max(100)).max(50).optional(),
  showIf: z.object({ fieldId: z.string(), equals: z.string() }).optional(),
});

/** Create or edit a template (§17). Editing an active template bumps its version; past submissions keep their own copy. */
export async function saveTemplate(templateId: string | null, _prev: TemplateState, form: FormData): Promise<TemplateState> {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "forms");
  let fields: FormField[];
  try {
    fields = z
      .array(fieldSchema)
      .max(100)
      .parse(JSON.parse(String(form.get("fields") ?? "[]")))
      .map((f) => ({ ...f, options: FIELD_TYPES[f.type].options ? (f.options ?? []).filter(Boolean) : undefined, help: f.help || undefined }));
  } catch {
    return { error: "The questions couldn't be read. Reload the page and try again." };
  }
  const meta = z
    .object({ name: z.string().trim().min(2, "Give the form a name.").max(120), category: z.string().trim().min(1, "Choose a category.").max(60), description: z.string().trim().max(1000) })
    .safeParse(Object.fromEntries(form));
  if (!meta.success) return { error: meta.error.issues[0].message };
  const problem = validateTemplate(fields);
  if (problem) return { error: problem };
  const values = {
    name: meta.data.name,
    category: meta.data.category,
    description: meta.data.description || null,
    fields,
    requiresApproval: form.get("requiresApproval") === "on",
    approvalLevels: form.get("requiresApproval") === "on" && form.get("approvalLevels") === "2" ? 2 : 1,
    onDemand: form.get("onDemand") === "on",
    updatedAt: new Date(),
  };

  const id = await withTenant(active.tenantId, async (tx) => {
    if (templateId) {
      const [t] = await tx.select().from(formTemplates).where(eq(formTemplates.id, templateId));
      if (!t) return null;
      const changed = JSON.stringify(t.fields) !== JSON.stringify(fields);
      await tx
        .update(formTemplates)
        .set({ ...values, version: t.status === "active" && changed ? t.version + 1 : t.version })
        .where(eq(formTemplates.id, templateId));
      await tx
        .insert(auditLog)
        .values({ tenantId: active.tenantId, actorUserId: user.id, action: "form.template_edit", entity: "form", entityId: templateId, meta: { name: values.name, fieldsChanged: changed } });
      return templateId;
    }
    const [t] = await tx
      .insert(formTemplates)
      .values({ tenantId: active.tenantId, ...values, createdBy: user.id })
      .returning({ id: formTemplates.id });
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "form.template_create", entity: "form", entityId: t.id, meta: { name: values.name } });
    return t.id;
  });
  if (!id) return { error: "That form no longer exists." };
  revalidatePath("/forms");
  redirect(`/forms/templates/${id}?saved=1`);
}

/** Publish (active), or archive. Archived forms stop new occurrences; existing submissions stay. */
export async function setTemplateStatus(templateId: string, status: "active" | "archived") {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "forms");
  await withTenant(active.tenantId, async (tx) => {
    await tx.update(formTemplates).set({ status, updatedAt: new Date() }).where(eq(formTemplates.id, templateId));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: `form.${status === "active" ? "publish" : "archive"}`, entity: "form", entityId: templateId });
  });
  revalidatePath("/forms");
  redirect(`/forms/templates/${templateId}?${status === "active" ? "published" : "archived"}=1`);
}

const assignSchema = z.object({
  kind: z.enum(["everyone", "people", "role", "site", "team", "employment_type"]),
  recurrence: z.enum(["once", "daily", "weekly", "monthly"]),
  trigger: z.enum(["none", "shift_start", "shift_end", "first_shift_at_site"]).default("none"),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a start date."),
  endDate: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/)
    .transform((s) => s || null),
  dueDays: z.coerce.number().int().min(0, "Due days can't be negative.").max(365),
});

/** Assign a published form (§17): to people, a role, site, team or employment type; once or recurring. */
export async function createAssignment(templateId: string, _prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "forms");
  const parsed = assignSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const values = form
    .getAll("values")
    .map(String)
    .map((s) => s.trim())
    .filter(Boolean);
  if (v.kind !== "everyone" && !values.length) return { error: "Choose who this form is for." };
  if (v.endDate && v.endDate < v.startDate) return { error: "The end date is before the start date." };
  const today = ymdIn(new Date());
  return withTenant(active.tenantId, async (tx) => {
    const [t] = await tx.select().from(formTemplates).where(eq(formTemplates.id, templateId));
    if (!t || t.status !== "active") return { error: "Publish the form before assigning it." };
    const [a] = await tx
      .insert(formAssignments)
      .values({
        tenantId: active.tenantId,
        templateId,
        target: { kind: v.kind, values },
        recurrence: v.trigger === "none" ? v.recurrence : "once",
        trigger: v.trigger,
        startDate: v.startDate,
        endDate: v.endDate,
        dueDays: v.dueDays,
        assignedBy: user.id,
      })
      .returning({ id: formAssignments.id });
    await syncRequests(tx, active.tenantId, today);
    const created = await tx.select({ employeeId: formRequests.employeeId }).from(formRequests).where(eq(formRequests.assignmentId, a.id));
    await notify(tx, active.tenantId, { employeeIds: [...new Set(created.map((c) => c.employeeId))] }, { kind: "approval", title: `New form to complete: ${t.name}`, href: "/me/forms" });
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: "form.assign",
      entity: "form",
      entityId: templateId,
      meta: { kind: v.kind, values, recurrence: v.recurrence, trigger: v.trigger, people: created.length },
    });
    revalidatePath("/forms");
    return {
      ok: created.length
        ? `Assigned to ${new Set(created.map((c) => c.employeeId)).size} ${new Set(created.map((c) => c.employeeId)).size === 1 ? "person" : "people"}.`
        : v.trigger !== "none"
          ? `Saved. ${TRIGGERS[v.trigger].label}: people get it automatically when their roster calls for it.`
          : v.startDate > today
            ? `Scheduled. People get it from ${v.startDate}.`
            : "Saved, but nobody matches yet.",
    };
  });
}

/** Stop an assignment: no new occurrences, and unstarted ones are cancelled. Submitted forms stay. */
export async function endAssignment(assignmentId: string) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "forms");
  await withTenant(active.tenantId, async (tx) => {
    await tx.update(formAssignments).set({ active: false }).where(eq(formAssignments.id, assignmentId));
    await tx
      .update(formRequests)
      .set({ status: "cancelled" })
      .where(and(eq(formRequests.assignmentId, assignmentId), inArray(formRequests.status, ["not_started", "in_progress"])));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "form.unassign", entity: "form", entityId: assignmentId });
  });
  revalidatePath("/forms");
  redirect("/forms?view=assignments&ended=1");
}

/** Review a submission (§16): approve, reject, or send back for correction. Reject and correction need a note. */
export async function reviewSubmission(requestId: string, decision: "approved" | "rejected" | "correction_requested", form: FormData) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "forms");
  const note = String(form.get("note") ?? "").trim();
  if (decision !== "approved" && note.length < 3) redirect(`/forms/submissions/${requestId}?error=note&decision=${decision}`);
  let problem: string | null = null;
  await withTenant(active.tenantId, async (tx) => {
    const [r] = await tx
      .select({ r: formRequests, name: formTemplates.name, levels: formTemplates.approvalLevels })
      .from(formRequests)
      .innerJoin(formTemplates, eq(formTemplates.id, formRequests.templateId))
      .where(eq(formRequests.id, requestId));
    if (!r || r.r.status !== "submitted") return;
    const step = decideReview({ levels: r.levels, step: r.r.reviewStep, approvals: r.r.approvals, role: active.role, userId: user.id }, decision);
    if ("error" in step) {
      problem = step.error;
      return;
    }
    const approvals = step.moved ? [...r.r.approvals, { step: r.r.reviewStep, userId: user.id, at: new Date().toISOString() }] : step.review === "approved" ? [...r.r.approvals, { step: r.r.reviewStep, userId: user.id, at: new Date().toISOString() }] : [];
    if (step.moved) {
      // First of two approvals: stays under review, now waiting for an admin.
      await tx.update(formRequests).set({ reviewStep: step.step, approvals, reviewNote: note || null }).where(eq(formRequests.id, requestId));
      await notify(tx, active.tenantId, { roles: ["admin"] }, { kind: "approval", title: `${r.name} needs a second approval`, detail: "A manager has approved it.", href: `/forms/submissions/${requestId}`, exceptUserId: user.id });
      await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "form.review", entity: "person", entityId: r.r.employeeId, meta: { form: r.name, requestId, decision, step: r.r.reviewStep, note: note || undefined } });
      return;
    }
    await tx
      .update(formRequests)
      .set({ review: step.review, reviewStep: 1, approvals, reviewedBy: user.id, reviewedAt: new Date(), reviewNote: note || null, ...(decision === "correction_requested" ? { status: "in_progress" as const } : {}) })
      .where(eq(formRequests.id, requestId));
    await notify(
      tx,
      active.tenantId,
      { employeeIds: [r.r.employeeId] },
      {
        kind: "approval",
        title: decision === "approved" ? `${r.name} approved` : decision === "rejected" ? `${r.name} rejected` : `${r.name} needs changes`,
        detail: note || undefined,
        href: `/me/forms/${requestId}`,
      },
    );
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: `form.review`,
      entity: "person",
      entityId: r.r.employeeId,
      meta: { form: r.name, requestId, decision, note: note || undefined },
    });
  });
  if (problem) redirect(`/forms/submissions/${requestId}?error=${encodeURIComponent(problem)}`);
  revalidatePath("/forms");
  redirect(`/forms/submissions/${requestId}?reviewed=1`);
}
