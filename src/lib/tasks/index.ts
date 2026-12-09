import "server-only";
import { and, asc, desc, eq, inArray, type SQL } from "drizzle-orm";
import type { Tx } from "@/db";
import { employees, taskAttachments, tasks, users } from "@/db/schema";
import type { TaskStatus } from "./rules";

export * from "./rules";

export type TaskFilters = { employeeId?: string; status?: TaskStatus };

/** Tasks with the person and photo count, soonest due first (up to 500). */
export async function listTasks(tx: Tx, f: TaskFilters = {}) {
  const where: SQL[] = [];
  if (f.employeeId) where.push(eq(tasks.employeeId, f.employeeId));
  if (f.status) where.push(eq(tasks.status, f.status));
  const rows = await tx
    .select({ t: tasks, first: employees.firstName, last: employees.lastName })
    .from(tasks)
    .innerJoin(employees, eq(employees.id, tasks.employeeId))
    .where(where.length ? and(...where) : undefined)
    .orderBy(asc(tasks.dueDate), desc(tasks.createdAt))
    .limit(500);
  const ids = rows.map((r) => r.t.id);
  const photos = ids.length ? await tx.select({ taskId: taskAttachments.taskId }).from(taskAttachments).where(inArray(taskAttachments.taskId, ids)) : [];
  const count = new Map<string, number>();
  for (const p of photos) count.set(p.taskId, (count.get(p.taskId) ?? 0) + 1);
  return rows.map(({ t, first, last }) => ({ ...t, person: `${first} ${last}`, photos: count.get(t.id) ?? 0 }));
}
export type TaskRow = Awaited<ReturnType<typeof listTasks>>[number];

/** One task with its person, who set it and decided it, and its photos. */
export async function loadTask(tx: Tx, id: string) {
  const [row] = await tx
    .select({ t: tasks, first: employees.firstName, last: employees.lastName, userId: employees.userId })
    .from(tasks)
    .innerJoin(employees, eq(employees.id, tasks.employeeId))
    .where(eq(tasks.id, id));
  if (!row) return null;
  const names = await tx
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(
      inArray(
        users.id,
        [row.t.assignedBy, row.t.decidedBy].filter((x): x is string => Boolean(x)),
      ),
    );
  const nameOf = (uid: string | null) => names.find((n) => n.id === uid)?.name ?? null;
  const attachments = await tx.select({ id: taskAttachments.id, name: taskAttachments.name }).from(taskAttachments).where(eq(taskAttachments.taskId, id)).orderBy(asc(taskAttachments.createdAt));
  return { ...row, assigner: nameOf(row.t.assignedBy), decider: nameOf(row.t.decidedBy), attachments };
}
