"use client";

import { Upload } from "lucide-react";
import { useState } from "react";
import { buttonClass, cn, fieldClass, FormMessage, textareaClass, useKeepValuesAction } from "@/components/ui";
import { ACCEPT, MAX_DOCUMENT_MB, TYPE_SUGGESTIONS } from "@/lib/documents/rules";
import { addDocument, type DocFormState } from "./document-actions";
import { LabeledField } from "./form-bits";

function Check({ name, label, help, defaultChecked, disabled }: { name: string; label: string; help?: string; defaultChecked?: boolean; disabled?: boolean }) {
  return (
    <label className={cn("flex items-start gap-2.5 text-xs text-ink", disabled && "opacity-50")}>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} disabled={disabled} className="mt-0.5 size-4 accent-[#092d72]" />
      <span>
        {label}
        {help && <span className="block text-[11px] text-subtle">{help}</span>}
      </span>
    </label>
  );
}

/** D7 "Add Document" (drawer). Values are kept when the server returns errors. */
export function AddDocumentForm({ employeeId, categories, isAdmin, cancelHref }: { employeeId: string; categories: { id: string; name: string }[]; isAdmin: boolean; cancelHref: string }) {
  const [state, onSubmit, pending] = useKeepValuesAction<DocFormState>(addDocument.bind(null, employeeId), {});
  const [category, setCategory] = useState("");
  const [visible, setVisible] = useState(true);
  const [fileName, setFileName] = useState<string | null>(null);
  const fe = state.fieldErrors ?? {};
  const suggestions = TYPE_SUGGESTIONS[categories.find((c) => c.id === category)?.name ?? ""] ?? [];

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <LabeledField label="Document name" required error={fe.name}>
        <input name="name" placeholder="e.g. First aid certificate" className={fieldClass} />
      </LabeledField>
      <div className="grid grid-cols-2 gap-3">
        <LabeledField label="Category" required error={fe.categoryId}>
          <select name="categoryId" value={category} onChange={(e) => setCategory(e.target.value)} className={fieldClass}>
            <option value="">Select</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </LabeledField>
        <LabeledField label="Type">
          <input name="docType" list="doc-types" className={fieldClass} />
          <datalist id="doc-types">
            {suggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </LabeledField>
        <LabeledField label="Document number">
          <input name="number" className={fieldClass} />
        </LabeledField>
        <LabeledField label="Issuer">
          <input name="issuer" placeholder="e.g. St John Ambulance" className={fieldClass} />
        </LabeledField>
        <LabeledField label="Issue date">
          <input name="issueDate" type="date" className={fieldClass} />
        </LabeledField>
        <LabeledField label="Expiry date" error={fe.expiryDate} help="Reminders at 90, 60, 30, 14 and 7 days.">
          <input name="expiryDate" type="date" className={fieldClass} />
        </LabeledField>
      </div>
      <LabeledField label="File" required error={fe.file} help={`PDF, JPG, PNG, HEIC, DOCX or XLSX, up to ${MAX_DOCUMENT_MB} MB.`}>
        <span
          className={cn(
            "flex h-16 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line bg-canvas text-xs text-ink hover:border-primary",
            fe.file && "border-danger",
          )}
        >
          <Upload className="size-4 text-primary" />
          {fileName ?? "Choose a file or take a photo"}
          <input name="file" type="file" accept={ACCEPT} className="sr-only" onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)} />
        </span>
      </LabeledField>
      <LabeledField label="Notes">
        <textarea name="notes" rows={2} className={textareaClass} />
      </LabeledField>
      <fieldset className="grid gap-2.5 rounded-md border border-line p-3">
        <legend className="px-1 text-[11px] font-medium text-subtle">Access and actions</legend>
        <Check name="confidential" label="Confidential" help={isAdmin ? "Admins only. Hidden from managers." : "Only admins can add confidential documents."} disabled={!isAdmin} />
        <label className="flex items-start gap-2.5 text-xs text-ink">
          <input type="checkbox" name="employeeVisible" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="mt-0.5 size-4 accent-[#092d72]" />
          <span>
            Visible to the person
            <span className="block text-[11px] text-subtle">They can view and download it from their own documents.</span>
          </span>
        </label>
        <Check name="needsVerification" label="Needs verification" help="A manager or admin confirms it's genuine." />
        <Check name="needsSignature" label="Needs signature" help="The person signs it electronically." disabled={!visible} />
        <Check name="needsAck" label="Needs acknowledgement" help="The person confirms they've read it." disabled={!visible} />
      </fieldset>
      {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
      <div className="flex justify-end gap-2">
        <a href={cancelHref} className={buttonClass.secondary}>
          Cancel
        </a>
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          {pending ? "Uploading…" : "Add document"}
        </button>
      </div>
    </form>
  );
}
