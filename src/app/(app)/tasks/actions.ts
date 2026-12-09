"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withTenant } from "@/db";
import { auditLog, employees, tasks } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { requireModule } from "@/lib/modules";
import { notify } from "@/lib/notifications";
import { loadTask, parseTask, returnError } from "@/lib/tasks";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/**
 * Allocate a task to one person ("p:<id>") or to everyone active in a team ("t:<id>"). Each person gets their own copy,
 * so each one ticks, submits and is reviewed separately.
 */
export async function createTask(form: FormData) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "tasks");
  const parsed = parseTask({ title: str(form, "title"), instructions: str(form, "instructions"), dueDate: str(form, "dueDate"), checklist: str(form, "checklist") }, ymdIn(new Date()));
  if ("errors" in parsed) redirect(`/tasks/new?error=${encodeURIComponent(Object.values(parsed.errors)[0])}`);
  const v = parsed.value;
  const target = str(form, "assignTo");
  const m = /^([pt]):([0-9a-f-]{36})$/.exec(target);
  if (!m) redirect(`/tasks/new?error=${encodeURIComponent("Choose who the task is for.")}`);

  const created = await withTenant(active.tenantId, async (tx) => {
    const people =
      m[1] === "p"
        ? await tx
            .select({ id: employees.id })
            .from(employees)
            .where(and(eq(employees.id, m[2]), eq(employees.status, "active")))
        : await tx
            .select({ id: employees.id })
            .from(employees)
            .where(and(eq(employees.teamId, m[2]), eq(employees.status, "active")));
    if (!people.length) return 0;
    const rows = await tx
      .insert(tasks)
      .values(people.map((p) => ({ tenantId: active.tenantId, employeeId: p.id, assignedBy: user.id, title: v.title, instructions: v.instructions, dueDate: v.dueDate, checklist: v.checklist })))
      .returning({ id: tasks.id, employeeId: tasks.employeeId });
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: "task.create",
      entity: "tenant",
      entityId: active.tenantId,
      meta: { title: v.title, people: rows.length, due: v.dueDate ?? undefined },
    });
    for (const r of rows)
      await notify(
        tx,
        active.tenantId,
        { employeeIds: [r.employeeId] },
        { kind: "approval", title: `New task: ${v.title}`, detail: v.dueDate ? `Due ${v.dueDate}` : "No due date", href: `/me/tasks/${r.id}` },
      );
    return rows.length;
  });
  if (!created) redirect(`/tasks/new?error=${encodeURIComponent("No active people to give the task to.")}`);
  revalidatePath("/tasks");
  redirect(`/tasks?created=${created}`);
}

type Decision = "approved" | "returned" | "cancelled";

/** Complete a submitted task, send it back with a reason, or cancel a task that isn't finished. */
export async function decideTask(taskId: string, decision: Decision, form: FormData) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "tasks");
  const note = str(form, "note").trim().slice(0, 300);
  if (decision === "returned" && returnError(note)) redirect(`/tasks/${taskId}?error=note`);
  await withTenant(active.tenantId, async (tx) => {
    const task = await loadTask(tx, taskId);
    if (!task) return;
    const from = decision === "cancelled" ? ["assigned", "in_progress", "submitted", "returned"] : ["submitted"];
    const [row] = await tx
      .update(tasks)
      .set({ status: decision, decidedBy: user.id, decidedAt: new Date(), decisionNote: note || null, updatedAt: new Date() })
      .where(and(eq(tasks.id, taskId), inArray(tasks.status, from as ("assigned" | "in_progress" | "submitted" | "returned")[])))
      .returning({ id: tasks.id });
    if (!row) return;
    await tx
      .insert(auditLog)
      .values({
        tenantId: active.tenantId,
        actorUserId: user.id,
        action: `task.${decision}`,
        entity: "person",
        entityId: task.t.employeeId,
        meta: { taskId, title: task.t.title, note: note || undefined },
      });
    const title = decision === "approved" ? "Task completed" : decision === "returned" ? "Task sent back" : "Task cancelled";
    await notify(tx, active.tenantId, { employeeIds: [task.t.employeeId] }, { kind: "approval", title: `${title}: ${task.t.title}`, detail: note || undefined, href: `/me/tasks/${taskId}` });
  });
  revalidatePath("/tasks");
  revalidatePath("/me/tasks");
  redirect(`/tasks/${taskId}?decided=${decision}`);
}
