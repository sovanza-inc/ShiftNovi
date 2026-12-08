"use client";

import { CircleAlert, CircleCheck, LoaderCircle, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { buttonClass, cn, fieldClass } from "@/components/ui";
import { ACCEPT, DOCUMENT_TYPES, MAX_DOCUMENT_MB } from "@/lib/documents/rules";
import { addBulkDocument } from "./document-actions";

const MAX_FILES = 20;

type Row = { key: string; file: File; name: string; expiry: string; status: "queued" | "uploading" | "done" | "error"; error?: string };

/** "First_aid-certificate.pdf" → "First aid certificate" */
const nameFromFile = (filename: string) =>
  filename
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);

/** Quick checks before upload so obvious mistakes show at once; the server checks type, content and size again. */
function precheck(file: File) {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (!DOCUMENT_TYPES[ext]) return "Not a PDF, JPG, PNG, HEIC, DOCX or XLSX file.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_DOCUMENT_MB * 1024 * 1024) return `Files can be up to ${MAX_DOCUMENT_MB} MB.`;
  return null;
}

/**
 * D7 bulk upload: pick several files, set the shared options once, adjust each name and expiry date, then upload.
 * Files go one at a time so each request stays under the size limit and one bad file doesn't lose the rest.
 */
export function BulkUploadForm({ employeeId, categories, isAdmin, doneHref }: { employeeId: string; categories: { id: string; name: string }[]; isAdmin: boolean; doneHref: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [category, setCategory] = useState("");
  const [visible, setVisible] = useState(true);
  const [flags, setFlags] = useState({ confidential: false, needsVerification: false, needsSignature: false, needsAck: false });
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  const patch = (key: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const done = rows.filter((r) => r.status === "done").length;
  const pending = rows.filter((r) => r.status === "queued" || r.status === "error").length;
  const finished = rows.length > 0 && !running && pending === 0;

  function add(list: FileList | null) {
    if (!list) return;
    setNote(null);
    const room = MAX_FILES - rows.length;
    const picked = [...list].slice(0, Math.max(room, 0));
    if (list.length > picked.length) setNote(`Up to ${MAX_FILES} files at a time. ${list.length - picked.length} not added.`);
    setRows((rs) => [
      ...rs,
      ...picked.map((file): Row => {
        const problem = precheck(file);
        return { key: `f${seq.current++}`, file, name: nameFromFile(file.name), expiry: "", status: problem ? "error" : "queued", error: problem ?? undefined };
      }),
    ]);
    if (input.current) input.current.value = "";
  }

  async function start() {
    if (!category) return setNote("Choose a category for these documents.");
    if (rows.some((r) => (r.status === "queued" || r.status === "error") && !precheck(r.file) && r.name.trim().length < 2)) return setNote("Give every document a name (at least 2 characters).");
    setNote(null);
    setRunning(true);
    for (const r of rows) {
      if (r.status === "done" || precheck(r.file)) continue;
      patch(r.key, { status: "uploading", error: undefined });
      const fd = new FormData();
      fd.set("name", r.name.trim());
      fd.set("categoryId", category);
      fd.set("expiryDate", r.expiry);
      fd.set("file", r.file);
      if (flags.confidential) fd.set("confidential", "on");
      if (visible) fd.set("employeeVisible", "on");
      if (flags.needsVerification) fd.set("needsVerification", "on");
      if (visible && flags.needsSignature) fd.set("needsSignature", "on");
      if (visible && flags.needsAck) fd.set("needsAck", "on");
      try {
        const res = await addBulkDocument(employeeId, fd);
        patch(r.key, res.ok ? { status: "done" } : { status: "error", error: res.error });
      } catch {
        patch(r.key, { status: "error", error: "Upload failed. Check your connection and try again." });
      }
    }
    setRunning(false);
  }

  const locked = running;
  return (
    <div className="grid gap-4">
      <label className="grid gap-1.5 text-xs text-ink">
        <span className="font-medium">
          Category <span className="text-danger">*</span>
        </span>
        <select value={category} onChange={(e) => setCategory(e.target.value)} disabled={locked} className={fieldClass} aria-label="Category for all documents">
          <option value="">Select</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>

      <fieldset className="grid gap-2.5 rounded-md border border-line p-3" disabled={locked}>
        <legend className="px-1 text-[11px] font-medium text-subtle">Access and actions (applies to every file)</legend>
        <label className={cn("flex items-start gap-2.5 text-xs text-ink", !isAdmin && "opacity-50")}>
          <input type="checkbox" checked={flags.confidential} disabled={!isAdmin} onChange={(e) => setFlags({ ...flags, confidential: e.target.checked })} className="mt-0.5 size-4 accent-[#092d72]" />
          <span>
            Confidential
            <span className="block text-[11px] text-subtle">{isAdmin ? "Admins only. Hidden from managers." : "Only admins can add confidential documents."}</span>
          </span>
        </label>
        <label className="flex items-start gap-2.5 text-xs text-ink">
          <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="mt-0.5 size-4 accent-[#092d72]" />
          <span>Visible to the person</span>
        </label>
        <label className="flex items-start gap-2.5 text-xs text-ink">
          <input type="checkbox" checked={flags.needsVerification} onChange={(e) => setFlags({ ...flags, needsVerification: e.target.checked })} className="mt-0.5 size-4 accent-[#092d72]" />
          <span>Needs verification</span>
        </label>
        <label className={cn("flex items-start gap-2.5 text-xs text-ink", !visible && "opacity-50")}>
          <input
            type="checkbox"
            checked={flags.needsSignature}
            disabled={!visible}
            onChange={(e) => setFlags({ ...flags, needsSignature: e.target.checked })}
            className="mt-0.5 size-4 accent-[#092d72]"
          />
          <span>Needs signature</span>
        </label>
        <label className={cn("flex items-start gap-2.5 text-xs text-ink", !visible && "opacity-50")}>
          <input type="checkbox" checked={flags.needsAck} disabled={!visible} onChange={(e) => setFlags({ ...flags, needsAck: e.target.checked })} className="mt-0.5 size-4 accent-[#092d72]" />
          <span>Needs acknowledgement</span>
        </label>
      </fieldset>

      <span
        className={cn(
          "flex h-16 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line bg-canvas text-xs text-ink hover:border-primary",
          locked && "pointer-events-none opacity-50",
        )}
      >
        <Upload className="size-4 text-primary" />
        Choose files (up to {MAX_FILES}, {MAX_DOCUMENT_MB} MB each)
        <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" aria-label="Choose files to upload" disabled={locked} onChange={(e) => add(e.target.files)} />
      </span>

      {rows.length > 0 && (
        <ul className="grid gap-2" aria-label="Files to upload">
          {rows.map((r) => (
            <li key={r.key} className="rounded-md border border-line p-2.5">
              <div className="flex items-center gap-2">
                <span className="shrink-0" aria-hidden>
                  {r.status === "done" ? (
                    <CircleCheck className="size-4 text-success" />
                  ) : r.status === "error" ? (
                    <CircleAlert className="size-4 text-danger" />
                  ) : r.status === "uploading" ? (
                    <LoaderCircle className="size-4 animate-spin text-primary" />
                  ) : (
                    <Upload className="size-4 text-subtle" />
                  )}
                </span>
                <input
                  value={r.name}
                  onChange={(e) => patch(r.key, { name: e.target.value })}
                  disabled={locked || r.status === "done"}
                  aria-label={`Name for ${r.file.name}`}
                  className={cn(fieldClass, "h-8 min-w-0 flex-1 text-xs")}
                />
                <input
                  type="date"
                  value={r.expiry}
                  onChange={(e) => patch(r.key, { expiry: e.target.value })}
                  disabled={locked || r.status === "done"}
                  aria-label={`Expiry date for ${r.file.name}`}
                  className={cn(fieldClass, "h-8 w-36 text-xs")}
                />
                {(r.status === "queued" || r.status === "error") && !locked && (
                  <button
                    type="button"
                    onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                    aria-label={`Remove ${r.file.name}`}
                    className="rounded-md p-1 text-subtle hover:bg-canvas hover:text-ink"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
              <p className={cn("mt-1 pl-6 text-[11px]", r.status === "error" ? "text-danger" : r.status === "done" ? "text-success" : "text-subtle")} role={r.status === "error" ? "alert" : undefined}>
                {r.file.name} · {r.status === "done" ? "Uploaded" : r.status === "uploading" ? "Uploading…" : r.status === "error" ? r.error : "Ready"}
              </p>
            </li>
          ))}
        </ul>
      )}

      {note && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-xs text-danger">
          {note}
        </p>
      )}
      <p aria-live="polite" className="text-xs text-subtle">
        {rows.length > 0 && `${done} of ${rows.length} uploaded${finished && done === rows.length ? "." : ""}`}
      </p>
      <div className="flex justify-end gap-2">
        <a href={doneHref} className={buttonClass.secondary}>
          {done > 0 ? "Done" : "Cancel"}
        </a>
        <button type="button" onClick={start} disabled={running || pending === 0} className={buttonClass.primary}>
          {running
            ? "Uploading…"
            : done > 0 && pending > 0
              ? `Retry ${pending} file${pending === 1 ? "" : "s"}`
              : pending === 0
                ? "Upload files"
                : `Upload ${pending} file${pending === 1 ? "" : "s"}`}
        </button>
      </div>
    </div>
  );
}
