"use client";

import { startTransition, useActionState } from "react";
import { cn, fieldClass } from "@/components/ui";
import { DIAL_CODES, fromE164 } from "@/lib/people/rules";

/** Label with a red asterisk for required fields (spec 1.2), the control, and its error underneath. */
export function LabeledField({
  label,
  required,
  error,
  help,
  children,
  className,
}: {
  label: string;
  required?: boolean;
  error?: string;
  help?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("grid content-start gap-1.5 text-xs text-ink", className)}>
      <span>
        {label}
        {required && <span className="ml-0.5 text-danger">*</span>}
      </span>
      {children}
      {error ? <span className="text-[11px] text-danger">{error}</span> : help ? <span className="text-[11px] text-subtle">{help}</span> : null}
    </label>
  );
}

/** International phone: country (flag + dialling code) and the local number. Stored as E.164 by the server. */
export function PhoneInput({ name, value, error, label, required }: { name: string; value?: string | null; error?: string; label: string; required?: boolean }) {
  const v = fromE164(value);
  return (
    <LabeledField label={label} required={required} error={error}>
      <span className="flex gap-2">
        <select name={`${name}Code`} defaultValue={v.code} aria-label={`${label} country`} className={cn(fieldClass, "w-28 shrink-0 px-2")}>
          {DIAL_CODES.map((c) => (
            <option key={c.iso} value={c.code}>
              {c.flag} +{c.code}
            </option>
          ))}
        </select>
        <input name={name} defaultValue={v.local} inputMode="tel" autoComplete="tel" placeholder="0412 345 678" className={fieldClass} />
      </span>
    </LabeledField>
  );
}

/** Cancel and Save & Continue, bottom right (spec 1.13). Cancel warns before leaving unsaved changes. */
export function FormActions({ cancelHref, pending, label = "Save & Continue" }: { cancelHref: string; pending: boolean; label?: string }) {
  return (
    <div className="mt-6 flex justify-end gap-2">
      <a
        href={cancelHref}
        onClick={(e) => {
          const form = (e.currentTarget as HTMLElement).closest("form");
          if (form?.dataset.dirty === "1" && !window.confirm("Leave without saving your changes?")) e.preventDefault();
        }}
        className="inline-flex h-9 items-center rounded-md border border-line bg-white px-4 text-[13px] font-medium text-ink hover:bg-canvas"
      >
        Cancel
      </a>
      <button type="submit" disabled={pending} className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-[13px] font-medium text-white hover:bg-primary/90 disabled:opacity-60">
        {pending ? "Saving…" : `${label} →`}
      </button>
    </div>
  );
}

/** Marks the form dirty on the first edit so Cancel can warn. */
export const markDirty = (e: React.FormEvent<HTMLFormElement>) => {
  e.currentTarget.dataset.dirty = "1";
};

/**
 * Like useActionState, but submits through onSubmit so React doesn't reset the form afterwards.
 * Long forms keep what was typed when the server sends back validation errors.
 */
export function useKeepValuesAction<S>(fn: (prev: Awaited<S>, form: FormData) => Promise<S>, initial: S) {
  const [state, dispatch, pending] = useActionState<S, FormData>(fn, initial as Awaited<S>);
  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => dispatch(data));
  };
  return [state, onSubmit, pending] as const;
}
