import "server-only";
import type { Tx } from "@/db";
import { files } from "@/db/schema";
import { checkUpload } from "@/lib/documents/rules";
import { type Answers, choicesOf, FILE_TYPES, type FormField, isVisible } from "./rules";

const MAX_FORM_FILE = 10 * 1024 * 1024;

async function storeFile(tx: Tx, tenantId: string, userId: string, data: Buffer, mime: string, name: string) {
  const [row] = await tx.insert(files).values({ tenantId, kind: "form", mime, size: data.length, data, createdBy: userId }).returning({ id: files.id });
  return { fileId: row.id, name: name.slice(0, 200), mime };
}

/**
 * Read answers from a submitted form ("a.<fieldId>" inputs), keeping earlier answers for file questions left empty.
 * Signatures (PNG from the pad), photos and uploads are checked and stored in `files` (kind "form").
 * Answers to questions hidden by conditional logic are dropped. Returns the answers, or a message per field.
 */
export async function readAnswers(
  tx: Tx,
  ctx: { tenantId: string; userId: string },
  fields: FormField[],
  form: FormData,
  previous: Answers,
): Promise<{ answers: Answers; fileErrors: Record<string, string> }> {
  const answers: Answers = {};
  const fileErrors: Record<string, string> = {};
  for (const f of fields) {
    const key = `a.${f.id}`;
    if (f.type === "checkboxes") {
      answers[f.id] = form
        .getAll(key)
        .map(String)
        .filter((v) => choicesOf(f).includes(v));
      continue;
    }
    if (!FILE_TYPES.includes(f.type)) {
      const v = form.get(key);
      if (typeof v === "string" && v.trim() !== "") answers[f.id] = v.trim();
      continue;
    }
    const v = form.get(key);
    if (f.type === "signature" && typeof v === "string" && v.startsWith("data:image/png;base64,")) {
      const png = Buffer.from(v.slice("data:image/png;base64,".length), "base64");
      if (png.length > 0 && png.length < 2 * 1024 * 1024 && png[0] === 0x89) answers[f.id] = await storeFile(tx, ctx.tenantId, ctx.userId, png, "image/png", "signature.png");
      else fileErrors[f.id] = "Draw your signature again.";
    } else if (v instanceof File && v.size > 0) {
      const buf = Buffer.from(await v.arrayBuffer());
      const ok = v.size > MAX_FORM_FILE ? { error: "Files can be up to 10 MB." } : checkUpload(v.name, v.size, new Uint8Array(buf.subarray(0, 16)));
      if ("error" in ok) fileErrors[f.id] = ok.error;
      else if (f.type === "photo" && !ok.mime.startsWith("image/")) fileErrors[f.id] = "Upload a photo (JPG, PNG or HEIC).";
      else answers[f.id] = await storeFile(tx, ctx.tenantId, ctx.userId, buf, ok.mime, v.name);
    } else if (previous[f.id]) {
      answers[f.id] = previous[f.id];
    }
  }
  for (const f of fields) if (!isVisible(f, answers, fields)) delete answers[f.id];
  return { answers, fileErrors };
}
