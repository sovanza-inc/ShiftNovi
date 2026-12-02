import { and, eq, ne } from "drizzle-orm";
import { withTenant } from "@/db";
import { files } from "@/db/schema";
import { getContext } from "@/lib/auth/session";

/**
 * Serve an uploaded image (photos, logos) to signed-in members of the workspace that owns it (row-level security does the scoping).
 * Documents are never served here: /documents/[id] applies confidentiality and logs downloads.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { active } = await getContext();
  const { id } = await params;
  if (!active || !/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const [f] = await withTenant(active.tenantId, (tx) =>
    tx
      .select({ mime: files.mime, data: files.data })
      .from(files)
      .where(and(eq(files.id, id), ne(files.kind, "document"))),
  );
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.data), { headers: { "content-type": f.mime, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" } });
}
