import { and, eq } from "drizzle-orm";
import { withTenant } from "@/db";
import { employees, files, taskAttachments, tasks } from "@/db/schema";
import { getContext } from "@/lib/auth/session";

/** A photo on a task: managers and admins, or the person the task is assigned to. */
export async function GET(_req: Request, { params }: { params: Promise<{ taskId: string; attachmentId: string }> }) {
  const { user, active } = await getContext();
  const { taskId, attachmentId } = await params;
  if (!active || !/^[0-9a-f-]{36}$/.test(taskId) || !/^[0-9a-f-]{36}$/.test(attachmentId)) return new Response("Not found", { status: 404 });

  const out = await withTenant(active.tenantId, async (tx) => {
    const [r] = await tx
      .select({ fileId: taskAttachments.fileId, name: taskAttachments.name, owner: employees.userId })
      .from(taskAttachments)
      .innerJoin(tasks, eq(tasks.id, taskAttachments.taskId))
      .innerJoin(employees, eq(employees.id, tasks.employeeId))
      .where(and(eq(taskAttachments.id, attachmentId), eq(taskAttachments.taskId, taskId)));
    if (!r || (active.role === "employee" && r.owner !== user.id)) return null;
    const [f] = await tx.select({ data: files.data, mime: files.mime }).from(files).where(eq(files.id, r.fileId));
    return f ? { ...f, name: r.name } : null;
  });
  if (!out) return new Response("Not found", { status: 404 });
  const inline = out.mime === "application/pdf" || out.mime.startsWith("image/");
  return new Response(new Uint8Array(out.data), {
    headers: {
      "content-type": out.mime,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(out.name)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
