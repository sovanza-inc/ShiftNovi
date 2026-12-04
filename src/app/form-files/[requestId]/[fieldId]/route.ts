import { eq } from "drizzle-orm";
import { withTenant } from "@/db";
import { employees, files, formRequests } from "@/db/schema";
import { getContext } from "@/lib/auth/session";

/** A file answer (signature, photo, upload) from a form submission: managers and admins, or the person who submitted it. */
export async function GET(_req: Request, { params }: { params: Promise<{ requestId: string; fieldId: string }> }) {
  const { user, active } = await getContext();
  const { requestId, fieldId } = await params;
  if (!active || !/^[0-9a-f-]{36}$/.test(requestId) || !/^[\w-]{1,40}$/.test(fieldId)) return new Response("Not found", { status: 404 });

  const out = await withTenant(active.tenantId, async (tx) => {
    const [r] = await tx
      .select({ answers: formRequests.answers, owner: employees.userId })
      .from(formRequests)
      .innerJoin(employees, eq(employees.id, formRequests.employeeId))
      .where(eq(formRequests.id, requestId));
    if (!r || (active.role === "employee" && r.owner !== user.id)) return null;
    const ans = r.answers[fieldId] as { fileId?: string; name?: string } | undefined;
    if (!ans?.fileId) return null;
    const [f] = await tx.select({ data: files.data, mime: files.mime }).from(files).where(eq(files.id, ans.fileId));
    return f ? { ...f, name: ans.name ?? "file" } : null;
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
