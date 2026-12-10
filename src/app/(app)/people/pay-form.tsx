"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { fieldClass, FormMessage } from "@/components/ui";
import { ALLOWANCE_FREQUENCIES, type Allowance, HOURS_PATTERNS, INSTRUMENTS, PAY_SCHEDULES, type PayConditions, RATE_TYPES } from "@/lib/people/pay";
import { EMPLOYMENT_TYPES } from "@/lib/people/rules";
import { type PersonFormState, savePay } from "./actions";
import { FormActions, LabeledField, markDirty, useKeepValuesAction } from "./form-bits";
import { CollapsibleSection } from "./profile-shell";

const opts = (m: Record<string, string>) =>
  Object.entries(m).map(([v, l]) => (
    <option key={v} value={v}>
      {l}
    </option>
  ));

const blankAllowance: Allowance = { name: "", amount: 0, frequency: "shift", taxable: true, from: "", until: "" };

/**
 * Pay Conditions (lead spec D3), the admin-entered parts: award and classification, pay rate, ordinary hours,
 * allowances and pay details. Advanced rules (overtime tiers, penalties) wait for the award engine.
 */
export function PayForm({
  id,
  hourlyRate,
  employmentType,
  conditions: c,
  canEdit,
  today,
}: {
  id: string;
  hourlyRate: string | null;
  employmentType: string | null;
  conditions: PayConditions;
  canEdit: boolean;
  today: string;
}) {
  const [state, onSubmit, pending] = useKeepValuesAction<PersonFormState>(savePay, {});
  const fe = state.fieldErrors ?? {};
  const [rows, setRows] = useState<{ key: number; a: Allowance }[]>(c.allowances.map((a, i) => ({ key: i, a })));
  const [nextKey, setNextKey] = useState(c.allowances.length);
  const toggleAll = (open: boolean) => document.querySelectorAll<HTMLDetailsElement>("form[data-pay] details").forEach((d) => (d.open = open));
  const dis = !canEdit;
  const val = (n: number | null) => (n === null ? "" : String(n));

  return (
    <form onSubmit={onSubmit} onChange={markDirty} noValidate data-pay>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="allowanceRows" value={rows.length} />
      <div className="mb-3 flex justify-end gap-3 text-xs">
        <button type="button" onClick={() => toggleAll(true)} className="text-primary hover:underline">
          Expand all
        </button>
        <button type="button" onClick={() => toggleAll(false)} className="text-primary hover:underline">
          Collapse all
        </button>
      </div>
      <div className="grid gap-4">
        <CollapsibleSection title="1. Award and classification">
          <div className="grid gap-4 md:grid-cols-2">
            <LabeledField label="Instrument" required>
              <select name="instrument" defaultValue={c.instrument} disabled={dis} className={fieldClass}>
                {opts(INSTRUMENTS)}
              </select>
            </LabeledField>
            <LabeledField label="Award or agreement" help="For example Cleaning Services Award 2020 (MA000022). Typed by hand until an award library is connected.">
              <input name="awardName" defaultValue={c.awardName} disabled={dis} maxLength={120} className={fieldClass} />
            </LabeledField>
            <LabeledField label="Classification or level">
              <input name="classification" defaultValue={c.classification} disabled={dis} maxLength={120} className={fieldClass} />
            </LabeledField>
            <LabeledField label="Award effective date" error={fe.awardEffective}>
              <input name="awardEffective" type="date" defaultValue={c.awardEffective} disabled={dis} className={fieldClass} />
            </LabeledField>
          </div>
        </CollapsibleSection>

        <CollapsibleSection title="2. Pay rate">
          <div className="grid gap-4 md:grid-cols-3">
            <LabeledField label="Rate type">
              <select name="rateType" defaultValue={c.rateType} disabled={dis} className={fieldClass}>
                {opts(RATE_TYPES)}
              </select>
            </LabeledField>
            <LabeledField label="Base hourly rate (AUD)" required error={fe.hourlyRate} help="Takes effect on the effective date; earlier rates are kept in the rate history.">
              <input name="hourlyRate" type="number" min={0} step="0.01" defaultValue={hourlyRate ?? ""} disabled={dis} className={fieldClass} />
            </LabeledField>
            <LabeledField label="Effective date" error={fe.effectiveDate} help="Today or later schedules the rate. A past date is a retrospective change and flags approved or exported pay for review.">
              <input name="effectiveDate" type="date" defaultValue={today} disabled={dis} className={fieldClass} />
            </LabeledField>
            <LabeledField label="Annual salary (AUD)" error={fe.salary} help="Used when the rate type is Salary.">
              <input name="salary" type="number" min={0} step="1" defaultValue={val(c.salary)} disabled={dis} className={fieldClass} />
            </LabeledField>
            <LabeledField label="Casual loading %" error={fe.casualLoading} help="Enter it once here so it is never applied twice.">
              <input name="casualLoading" type="number" min={0} max={100} step="0.5" defaultValue={val(c.casualLoading)} disabled={dis} className={fieldClass} />
            </LabeledField>
          </div>
          <p className="mt-3 text-[11px] text-subtle">
            Employment type: {employmentType ? EMPLOYMENT_TYPES[employmentType as keyof typeof EMPLOYMENT_TYPES] : "not set"} (from the Employment tab).
            {dis && " Only workspace admins can change pay."}
          </p>
        </CollapsibleSection>

        <CollapsibleSection title="3. Ordinary hours">
          <div className="grid gap-4 md:grid-cols-4">
            <LabeledField label="Pattern">
              <select name="hoursPattern" defaultValue={c.hoursPattern} disabled={dis} className={fieldClass}>
                {opts(HOURS_PATTERNS)}
              </select>
            </LabeledField>
            <LabeledField label="Contracted weekly hours" error={fe.weeklyHours}>
              <input name="weeklyHours" type="number" min={0} max={168} step="0.5" defaultValue={val(c.weeklyHours)} disabled={dis} className={fieldClass} />
            </LabeledField>
            <LabeledField label="Days per week" error={fe.daysPerWeek}>
              <input name="daysPerWeek" type="number" min={0} max={7} step="1" defaultValue={val(c.daysPerWeek)} disabled={dis} className={fieldClass} />
            </LabeledField>
            <LabeledField label="Minimum engagement (hours)" error={fe.minEngagementHours}>
              <input name="minEngagementHours" type="number" min={0} max={24} step="0.5" defaultValue={val(c.minEngagementHours)} disabled={dis} className={fieldClass} />
            </LabeledField>
          </div>
        </CollapsibleSection>

        <CollapsibleSection
          title="4. Allowances"
          aside={
            canEdit && rows.length < 10 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  setRows([...rows, { key: nextKey, a: blankAllowance }]);
                  setNextKey(nextKey + 1);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary"
              >
                <Plus className="size-3.5" /> Add allowance
              </button>
            ) : null
          }
        >
          {rows.length === 0 ? (
            <p className="text-xs text-subtle">No allowances. They are listed here for payroll; automatic triggers come with the pay rules engine.</p>
          ) : (
            <div className="grid gap-3">
              {rows.map((r, i) => (
                <div key={r.key} className="grid items-start gap-3 rounded-lg border border-line-soft p-3 md:grid-cols-[1.4fr_0.8fr_1fr_0.8fr_0.9fr_0.9fr_auto]">
                  <LabeledField label="Name" error={fe[`al.${i}.name`]}>
                    <input name={`al.${i}.name`} defaultValue={r.a.name} disabled={dis} maxLength={80} className={fieldClass} />
                  </LabeledField>
                  <LabeledField label="Amount (AUD)" error={fe[`al.${i}.amount`]}>
                    <input name={`al.${i}.amount`} type="number" min={0} step="0.01" defaultValue={r.a.amount || ""} disabled={dis} className={fieldClass} />
                  </LabeledField>
                  <LabeledField label="Frequency">
                    <select name={`al.${i}.frequency`} defaultValue={r.a.frequency} disabled={dis} className={fieldClass}>
                      {opts(ALLOWANCE_FREQUENCIES)}
                    </select>
                  </LabeledField>
                  <label className="mt-6 flex items-center gap-2 text-xs text-ink">
                    <input type="checkbox" name={`al.${i}.taxable`} defaultChecked={r.a.taxable} disabled={dis} /> Taxable
                  </label>
                  <LabeledField label="From" error={fe[`al.${i}.from`]}>
                    <input name={`al.${i}.from`} type="date" defaultValue={r.a.from} disabled={dis} className={fieldClass} />
                  </LabeledField>
                  <LabeledField label="Until" error={fe[`al.${i}.until`]}>
                    <input name={`al.${i}.until`} type="date" defaultValue={r.a.until} disabled={dis} className={fieldClass} />
                  </LabeledField>
                  {canEdit && (
                    <button
                      type="button"
                      aria-label={`Remove allowance ${i + 1}`}
                      onClick={() => setRows(rows.filter((x) => x.key !== r.key))}
                      className="mt-6 rounded-md p-2 text-subtle hover:bg-pale hover:text-danger"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CollapsibleSection>

        <CollapsibleSection title="5. Pay details">
          <div className="grid gap-4 md:grid-cols-3">
            <LabeledField label="Pay schedule">
              <select name="paySchedule" defaultValue={c.paySchedule} disabled={dis} className={fieldClass}>
                {opts(PAY_SCHEDULES)}
              </select>
            </LabeledField>
            <LabeledField label="Pay group">
              <input name="payGroup" defaultValue={c.payGroup} disabled={dis} maxLength={80} className={fieldClass} />
            </LabeledField>
            <LabeledField label="Cost centre">
              <input name="costCentre" defaultValue={c.costCentre} disabled={dis} maxLength={80} className={fieldClass} />
            </LabeledField>
          </div>
        </CollapsibleSection>
      </div>
      {state.error && (
        <div className="mt-4">
          <FormMessage tone="error">{state.error}</FormMessage>
        </div>
      )}
      {canEdit && <FormActions cancelHref="/people" pending={pending} />}
    </form>
  );
}
