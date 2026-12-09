"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withTenant } from "@/db";
import { auditLog, taskAttachments, tasks } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { storeDocumentFile } from "@/lib/documents";
import { notify } from "@/lib/notifications";
import { myEmployee } from "@/lib/people/employee";
import { requireModule } from "@/lib/modules";
import { applyTicks, MAX_PHOTOS, submitError } from "@/lib/tasks";

/**
 * Save progress on a task, or submit it for review. Ticks the checklist, keeps a note and adds photos.
 * Submitting needs every checklist item ticked. Redirects back to the task with ?saved, ?submitted or ?error.
 */
export async function saveTask(taskId: string, submit: boolean, form: FormData) {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "tasks");
  const doneIds = form.getAll("done").map(String);
  const note = String(form.get("note") ?? "")
    .trim()
    .slice(0, 500);
  const photos = form.getAll("photo").filter((f): f is File => f instanceof File && f.size > 0);
  const back = (q: string) => `/me/tasks/${taskId}?${q}`;

  const result = await withTenant(active.tenantId, async (tx): Promise<string> => {
    const me = await myEmployee(tx, user.id);
    if (!me) return "error=notlinked";
    const [task] = await tx
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.employeeId, me.e.id), inArray(tasks.status, ["assigned", "in_progress", "returned"])));
    if (!task) return "error=closed";
    const existing = await tx.select({ id: taskAttachments.id }).from(taskAttachments).where(eq(taskAttachments.taskId, taskId));
    if (existing.length + photos.length > MAX_PHOTOS) return "error=photos";
    const checklist = applyTicks(task.checklist, doneIds);
    if (submit && submitError(checklist)) return "error=ticks";

    const stored = [];
    for (const f of photos) {
      const s = await storeDocumentFile(tx, active.tenantId, user.id, f);
      if ("error" in s) return "error=file";
      stored.push(s);
    }
    if (stored.length) await tx.insert(taskAttachments).values(stored.map((s) => ({ tenantId: active.tenantId, taskId, fileId: s.fileId, name: s.filename })));
    const status = submit ? "submitted" : task.status === "assigned" ? "in_progress" : task.status;
    await tx
      .update(tasks)
      .set({ checklist, completionNote: note || null, status, updatedAt: new Date(), ...(submit ? { submittedAt: new Date(), decisionNote: null } : {}) })
      .where(eq(tasks.id, taskId));
    if (submit) {
      await tx
        .insert(auditLog)
        .values({
          tenantId: active.tenantId,
          actorUserId: user.id,
          action: "task.submit",
          entity: "person",
          entityId: me.e.id,
          meta: { taskId, title: task.title, photos: existing.length + stored.length },
        });
      await notify(
        tx,
        active.tenantId,
        { roles: ["manager", "admin"] },
        { kind: "approval", title: `Task submitted by ${me.e.firstName} ${me.e.lastName}`, detail: task.title, href: `/tasks/${taskId}`, exceptUserId: user.id },
      );
    }
    return submit ? "submitted=1" : "saved=1";
  });
  revalidatePath("/me/tasks");
  revalidatePath(`/me/tasks/${taskId}`);
  revalidatePath("/tasks");
  redirect(back(result));
}
