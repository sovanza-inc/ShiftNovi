import { eq } from "drizzle-orm";
import { withTenant } from "@/db";
import { files } from "@/db/schema";
import { getContext } from "@/lib/auth/session";

/** Serve an uploaded file to signed-in members of the workspace that owns it (row-level security does the scoping). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { active } = await getContext();
  const { id } = await params;
  if (!active || !/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const [f] = await withTenant(active.tenantId, (tx) => tx.select({ mime: files.mime, data: files.data }).from(files).where(eq(files.id, id)));
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.data), { headers: { "content-type": f.mime, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" } });
}
