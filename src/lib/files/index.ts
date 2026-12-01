import "server-only";
import type { Tx } from "@/db";
import { files } from "@/db/schema";

/** Store an uploaded JPG/PNG in the files table (tenant-scoped by RLS). Returns its /files/<id> URL, or a message for the user. */
export async function saveImage(tx: Tx, opts: { tenantId: string; userId: string; file: File; kind: string; maxMb: number; noun: string }): Promise<{ url: string; id: string } | { error: string }> {
  const { file } = opts;
  if (!["image/jpeg", "image/png"].includes(file.type)) return { error: `Upload a JPG or PNG ${opts.noun}.` };
  if (file.size > opts.maxMb * 1024 * 1024) return { error: `The ${opts.noun} must be ${opts.maxMb} MB or smaller.` };
  const [row] = await tx
    .insert(files)
    .values({ tenantId: opts.tenantId, kind: opts.kind, mime: file.type, size: file.size, data: Buffer.from(await file.arrayBuffer()), createdBy: opts.userId })
    .returning({ id: files.id });
  return { url: `/files/${row.id}`, id: row.id };
}
