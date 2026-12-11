import { and, eq } from "drizzle-orm";
import { withTenant } from "@/db";
import { conversationMembers, files, messageAttachments, messages } from "@/db/schema";
import { getContext } from "@/lib/auth/session";

/** A file attached to a message: only people in that conversation can open it. */
export async function GET(_req: Request, { params }: { params: Promise<{ attachmentId: string }> }) {
  const { user, active } = await getContext();
  const { attachmentId } = await params;
  if (!active || !/^[0-9a-f-]{36}$/.test(attachmentId)) return new Response("Not found", { status: 404 });

  const out = await withTenant(active.tenantId, async (tx) => {
    const [r] = await tx
      .select({ fileId: messageAttachments.fileId, name: messageAttachments.name })
      .from(messageAttachments)
      .innerJoin(messages, eq(messages.id, messageAttachments.messageId))
      .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, messages.conversationId), eq(conversationMembers.userId, user.id)))
      .where(eq(messageAttachments.id, attachmentId));
    if (!r) return null;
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
