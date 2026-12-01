"use client";

import { fieldClass, FormMessage } from "@/components/ui";
import { EMPLOYMENT_TYPES } from "@/lib/people/rules";
import { type PersonFormState, savePay } from "./actions";
import { FormActions, LabeledField, markDirty, useKeepValuesAction } from "./form-bits";
import { Section } from "./profile-shell";

/** Pay Conditions, first part: the base hourly rate used for timesheets and labour cost until the award engine lands. */
export function PayForm({ id, hourlyRate, employmentType, canEdit, today }: { id: string; hourlyRate: string | null; employmentType: string | null; canEdit: boolean; today: string }) {
  const [state, onSubmit, pending] = useKeepValuesAction<PersonFormState>(savePay, {});
  const fe = state.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} onChange={markDirty} noValidate>
      <input type="hidden" name="id" value={id} />
      <Section title="Pay rate">
        <div className="grid gap-4 md:grid-cols-3">
          <LabeledField label="Rate type">
            <input value="Hourly" readOnly className={fieldClass} />
          </LabeledField>
          <LabeledField
            label="Base hourly rate (AUD)"
            required
            error={fe.hourlyRate}
            help={employmentType === "casual" ? "Enter the base rate; casual loading is applied by the pay rules." : undefined}
          >
            <input name="hourlyRate" type="number" min={0} step="0.01" defaultValue={hourlyRate ?? ""} disabled={!canEdit} className={fieldClass} />
          </LabeledField>
          <LabeledField label="Effective date">
            <input name="effectiveDate" type="date" defaultValue={today} disabled={!canEdit} className={fieldClass} />
          </LabeledField>
        </div>
        <p className="mt-3 text-[11px] text-subtle">
          Employment type: {employmentType ? EMPLOYMENT_TYPES[employmentType as keyof typeof EMPLOYMENT_TYPES] : "not set"} (from the Employment tab).
          {!canEdit && " Only workspace admins can change pay rates."}
        </p>
      </Section>
      {state.error && (
        <div className="mt-4">
          <FormMessage tone="error">{state.error}</FormMessage>
        </div>
      )}
      {canEdit && <FormActions cancelHref="/people" pending={pending} />}
    </form>
  );
}
