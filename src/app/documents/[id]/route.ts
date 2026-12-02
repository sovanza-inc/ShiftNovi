import { and, eq } from "drizzle-orm";
import { withTenant } from "@/db";
import { auditLog, documentVersions, files } from "@/db/schema";
import { getContext } from "@/lib/auth/session";
import { loadDocument, type Viewer } from "@/lib/documents";
import { myEmployee } from "@/lib/people/employee";

/**
 * Download one version of a document (?v=2, default latest). Applies the same visibility as the pages
 * (confidential = admins only; people see their own when allowed) and logs every download (D7).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, active } = await getContext();
  const { id } = await params;
  if (!active || !/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const wanted = Number(new URL(req.url).searchParams.get("v")) || null;

  const out = await withTenant(active.tenantId, async (tx) => {
    const me = active.role === "employee" ? await myEmployee(tx, user.id) : null;
    const viewer: Viewer = { role: active.role, employeeId: me?.e.id ?? null };
    const doc = await loadDocument(tx, id, viewer);
    if (!doc) return null;
    const version = wanted ? doc.versions.find((v) => v.version === wanted) : doc.versions[0];
    if (!version) return null;
    const [f] = await tx
      .select({ data: files.data })
      .from(files)
      .innerJoin(documentVersions, eq(documentVersions.fileId, files.id))
      .where(and(eq(files.id, version.fileId), eq(documentVersions.id, version.id)));
    if (!f) return null;
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: "document.download",
      entity: "person",
      entityId: doc.employeeId,
      meta: { document: doc.name, documentId: doc.id, version: version.version },
    });
    return { data: f.data, mime: version.mime, filename: version.filename };
  });
  if (!out) return new Response("Not found", { status: 404 });
  const inline = out.mime === "application/pdf" || out.mime.startsWith("image/");
  return new Response(new Uint8Array(out.data), {
    headers: {
      "content-type": out.mime,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(out.filename)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      // Uploaded files never run scripts in our origin.
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
