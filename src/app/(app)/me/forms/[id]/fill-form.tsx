"use client";

import { FormRenderer } from "@/components/forms/form-renderer";
import { buttonClass, FormMessage, useKeepValuesAction } from "@/components/ui";
import type { Answers, FormField } from "@/lib/forms/rules";
import { type FillState, saveForm } from "../actions";

/** Fill in an assigned or on-demand form: save a draft any time, submit when complete. */
export function FillForm({ requestId, fields, answers }: { requestId: string; fields: FormField[]; answers: Answers }) {
  const [state, onSubmit, pending] = useKeepValuesAction<FillState>(saveForm.bind(null, requestId), {});
  return (
    <form onSubmit={onSubmit} encType="multipart/form-data" noValidate className="grid gap-6">
      <FormRenderer fields={fields} answers={answers} errors={state.errors} fileBase={`/form-files/${requestId}`} />
      {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
      {state.ok && !pending && <FormMessage tone="ok">{state.ok}</FormMessage>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line-soft pt-4">
        <button type="submit" name="intent" value="draft" disabled={pending} className={buttonClass.secondary}>
          Save draft
        </button>
        <button type="submit" name="intent" value="submit" disabled={pending} className={buttonClass.primary}>
          {pending ? "Saving…" : "Submit form"}
        </button>
      </div>
    </form>
  );
}
