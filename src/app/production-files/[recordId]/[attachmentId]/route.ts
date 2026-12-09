import { and, eq } from "drizzle-orm";
import { withTenant } from "@/db";
import { employees, files, productionAttachments, productionRecords } from "@/db/schema";
import { getContext } from "@/lib/auth/session";

/** Evidence on a production record: managers and admins, or the person who made the record. */
export async function GET(_req: Request, { params }: { params: Promise<{ recordId: string; attachmentId: string }> }) {
  const { user, active } = await getContext();
  const { recordId, attachmentId } = await params;
  if (!active || !/^[0-9a-f-]{36}$/.test(recordId) || !/^[0-9a-f-]{36}$/.test(attachmentId)) return new Response("Not found", { status: 404 });

  const out = await withTenant(active.tenantId, async (tx) => {
    const [r] = await tx
      .select({ fileId: productionAttachments.fileId, name: productionAttachments.name, owner: employees.userId })
      .from(productionAttachments)
      .innerJoin(productionRecords, eq(productionRecords.id, productionAttachments.recordId))
      .innerJoin(employees, eq(employees.id, productionRecords.employeeId))
      .where(and(eq(productionAttachments.id, attachmentId), eq(productionAttachments.recordId, recordId)));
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
