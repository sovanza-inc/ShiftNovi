"use client";

import { ArrowDown, ArrowUp, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { FormRenderer } from "@/components/forms/form-renderer";
import { buttonClass, cn, fieldClass, FormMessage, textareaClass, useKeepValuesAction } from "@/components/ui";
import { choicesOf, FIELD_TYPES, FORM_CATEGORIES, type FormField, type FormFieldType, newFieldId } from "@/lib/forms/rules";
import { saveTemplate, type TemplateState } from "../../actions";

type Meta = { name: string; category: string; description: string; requiresApproval: boolean; approvalLevels: number; onDemand: boolean };

/** §17 template builder: questions of 15 types, required flags, options, and "show only if" conditions. */
export function TemplateBuilder({ templateId, initial, meta }: { templateId: string | null; initial: FormField[]; meta: Meta }) {
  const [fields, setFields] = useState<FormField[]>(initial);
  const [preview, setPreview] = useState(false);
  const [newType, setNewType] = useState<FormFieldType>("short_text");
  const [state, onSubmit, pending] = useKeepValuesAction<TemplateState>(saveTemplate.bind(null, templateId), {});

  const update = (i: number, patch: Partial<FormField>) => setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const move = (i: number, d: -1 | 1) =>
    setFields((fs) => {
      const out = [...fs];
      [out[i], out[i + d]] = [out[i + d], out[i]];
      // A condition must point at a question above it.
      return out.map((f, j) => (f.showIf && out.findIndex((p) => p.id === f.showIf!.fieldId) >= j ? { ...f, showIf: undefined } : f));
    });
  const remove = (i: number) => setFields((fs) => fs.filter((_, j) => j !== i).map((f) => (f.showIf?.fieldId === fs[i].id ? { ...f, showIf: undefined } : f)));
  const add = () => setFields((fs) => [...fs, { id: newFieldId(), type: newType, label: "", required: false, ...(FIELD_TYPES[newType].options ? { options: ["", ""] } : {}) }]);

  return (
    <form onSubmit={onSubmit} className="grid gap-5">
      <input type="hidden" name="fields" value={JSON.stringify(fields)} />
      <div className="grid gap-4 rounded-card border border-line bg-white p-5 md:grid-cols-2">
        <label className="grid gap-1.5 text-xs text-ink">
          Form name <span className="sr-only">(required)</span>
          <input name="name" defaultValue={meta.name} placeholder="e.g. Vehicle inspection" className={fieldClass} />
        </label>
        <label className="grid gap-1.5 text-xs text-ink">
          Category
          <input name="category" list="form-categories" defaultValue={meta.category} className={fieldClass} />
          <datalist id="form-categories">
            {FORM_CATEGORIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="grid gap-1.5 text-xs text-ink md:col-span-2">
          Description (optional)
          <textarea name="description" rows={2} defaultValue={meta.description} className={textareaClass} />
        </label>
        <label className="flex items-start gap-2.5 text-xs text-ink">
          <input type="checkbox" name="requiresApproval" defaultChecked={meta.requiresApproval} className="mt-0.5 size-4 accent-[#092d72]" />
          <span>
            Needs approval
            <span className="block text-[11px] text-subtle">A manager approves, rejects or asks for corrections.</span>
            <select name="approvalLevels" defaultValue={String(meta.approvalLevels)} className="mt-1.5 h-9 rounded-md border border-line bg-white px-2 text-xs text-ink">
              <option value="1">One approval (a manager or admin)</option>
              <option value="2">Two approvals (a manager or admin, then a different admin)</option>
            </select>
          </span>
        </label>
        <label className="flex items-start gap-2.5 text-xs text-ink">
          <input type="checkbox" name="onDemand" defaultChecked={meta.onDemand} className="mt-0.5 size-4 accent-[#092d72]" />
          <span>
            Anyone can submit it any time
            <span className="block text-[11px] text-subtle">For incident and hazard reports. No assignment needed.</span>
          </span>
        </label>
      </div>

      <div className="flex items-center gap-2">
        <h2 className="text-[15px] font-semibold text-ink">Questions ({fields.length})</h2>
        <span className="flex-1" />
        <button type="button" onClick={() => setPreview((p) => !p)} className={buttonClass.secondary}>
          {preview ? <Pencil className="size-4" /> : <Eye className="size-4" />} {preview ? "Edit questions" : "Preview"}
        </button>
      </div>

      {preview ? (
        <div className="rounded-card border border-line bg-white p-6">
          {fields.length ? <FormRenderer fields={fields.filter((f) => f.label.trim())} /> : <p className="text-xs text-subtle">Add questions to preview the form.</p>}
        </div>
      ) : (
        <ol className="grid gap-3">
          {fields.map((f, i) => {
            const parents = fields.slice(0, i).filter((p) => choicesOf(p).length > 0);
            const parent = parents.find((p) => p.id === f.showIf?.fieldId);
            return (
              <li key={f.id} className="grid gap-3 rounded-card border border-line bg-white p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-subtle">{i + 1}.</span>
                  <input
                    aria-label={`Question ${i + 1} label`}
                    value={f.label}
                    onChange={(e) => update(i, { label: e.target.value })}
                    placeholder="Question"
                    className={cn(fieldClass, "min-w-0 flex-1")}
                  />
                  <select
                    aria-label={`Question ${i + 1} type`}
                    value={f.type}
                    onChange={(e) => {
                      const type = e.target.value as FormFieldType;
                      update(i, { type, options: FIELD_TYPES[type].options ? (f.options?.length ? f.options : ["", ""]) : undefined });
                    }}
                    className={cn(fieldClass, "w-44")}
                  >
                    {Object.entries(FIELD_TYPES).map(([k, t]) => (
                      <option key={k} value={k}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1.5 text-xs text-ink">
                    <input type="checkbox" checked={f.required} onChange={(e) => update(i, { required: e.target.checked })} className="size-4 accent-[#092d72]" /> Required
                  </label>
                  <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1.5 text-subtle hover:bg-canvas disabled:opacity-30">
                    <ArrowUp className="size-4" />
                  </button>
                  <button type="button" aria-label="Move down" disabled={i === fields.length - 1} onClick={() => move(i, 1)} className="rounded p-1.5 text-subtle hover:bg-canvas disabled:opacity-30">
                    <ArrowDown className="size-4" />
                  </button>
                  <button type="button" aria-label="Remove question" onClick={() => remove(i)} className="rounded p-1.5 text-danger hover:bg-danger-soft">
                    <Trash2 className="size-4" />
                  </button>
                </div>
                {FIELD_TYPES[f.type].options && (
                  <label className="grid gap-1 text-[11px] text-subtle">
                    Options, one per line
                    <textarea
                      aria-label={`Question ${i + 1} options`}
                      rows={3}
                      value={(f.options ?? []).join("\n")}
                      onChange={(e) => update(i, { options: e.target.value.split("\n") })}
                      className={textareaClass}
                    />
                  </label>
                )}
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-subtle">
                  <input value={f.help ?? ""} onChange={(e) => update(i, { help: e.target.value })} placeholder="Help text (optional)" className={cn(fieldClass, "h-8 max-w-xs text-xs")} />
                  {parents.length > 0 && (
                    <>
                      <span>Show only if</span>
                      <select
                        aria-label={`Question ${i + 1} condition`}
                        value={f.showIf?.fieldId ?? ""}
                        onChange={(e) => {
                          const p = parents.find((x) => x.id === e.target.value);
                          update(i, { showIf: p ? { fieldId: p.id, equals: choicesOf(p)[0] ?? "" } : undefined });
                        }}
                        className={cn(fieldClass, "h-8 w-48 text-xs")}
                      >
                        <option value="">Always shown</option>
                        {parents.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label || "Untitled question"}
                          </option>
                        ))}
                      </select>
                      {parent && (
                        <>
                          <span>is</span>
                          <select
                            aria-label={`Question ${i + 1} condition answer`}
                            value={f.showIf!.equals}
                            onChange={(e) => update(i, { showIf: { fieldId: parent.id, equals: e.target.value } })}
                            className={cn(fieldClass, "h-8 w-36 text-xs")}
                          >
                            {choicesOf(parent)
                              .filter(Boolean)
                              .map((c) => (
                                <option key={c}>{c}</option>
                              ))}
                          </select>
                        </>
                      )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
          <li className="flex flex-wrap items-center gap-2 rounded-card border border-dashed border-line p-3">
            <select aria-label="New question type" value={newType} onChange={(e) => setNewType(e.target.value as FormFieldType)} className={cn(fieldClass, "w-48")}>
              {Object.entries(FIELD_TYPES).map(([k, t]) => (
                <option key={k} value={k}>
                  {t.label}
                </option>
              ))}
            </select>
            <button type="button" onClick={add} className={buttonClass.secondary}>
              <Plus className="size-4" /> Add question
            </button>
          </li>
        </ol>
      )}

      {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
      <div className="flex justify-end">
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          {pending ? "Saving…" : "Save form"}
        </button>
      </div>
    </form>
  );
}
