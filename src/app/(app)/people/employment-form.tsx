"use client";

import { ChevronDown, Info } from "lucide-react";
import { useState } from "react";
import { fieldClass, FormMessage } from "@/components/ui";
import { EMPLOYMENT_STATUSES, EMPLOYMENT_TYPES, PROBATION_MONTHS, probationEnd } from "@/lib/people/rules";
import { type PersonFormState, saveEmployment } from "./actions";
import { FormActions, LabeledField, markDirty, useKeepValuesAction } from "./form-bits";
import { Section } from "./profile-shell";

export type EmploymentValues = {
  id: string;
  employmentType: string | null;
  fixedTerm: boolean;
  jobTitle: string | null;
  employmentStatus: string;
  startedOn: string | null;
  endDate: string | null;
  siteId: string | null;
  additionalSiteIds: string[];
  teamId: string | null;
  additionalTeamIds: string[];
  managerId: string | null;
  secondaryManagerId: string | null;
  probationMonths: number | null;
  probationEnd: string | null;
  apprentice: boolean;
  tags: string[];
  systemAccessDate: string | null;
};
type Option = { id: string; name: string };

/** Checkbox list used for "additional" sites and teams (shown as chips once ticked). */
function MultiPick({ name, options, selected, exclude }: { name: string; options: Option[]; selected: string[]; exclude?: string }) {
  const list = options.filter((o) => o.id !== exclude);
  if (!list.length) return <p className="text-[11px] text-subtle">Nothing else to add.</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {list.map((o) => (
        <label
          key={o.id}
          className="flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs text-ink has-checked:border-primary has-checked:bg-pale has-checked:text-navy"
        >
          <input type="checkbox" name={name} value={o.id} defaultChecked={selected.includes(o.id)} className="size-3.5 accent-[#0077ff]" />
          {o.name}
        </label>
      ))}
    </div>
  );
}

/** People › Employment (spec 2.x). */
export function EmploymentForm({
  v,
  sites,
  teams,
  staff,
  jobTitles,
  tagOptions,
  today,
}: {
  v: EmploymentValues;
  sites: Option[];
  teams: Option[];
  staff: Option[];
  jobTitles: string[];
  tagOptions: string[];
  today: string;
}) {
  const [state, onSubmit, pending] = useKeepValuesAction<PersonFormState>(saveEmployment, {});
  const fe = state.fieldErrors ?? {};
  const [fixedTerm, setFixedTerm] = useState(v.fixedTerm);
  const [start, setStart] = useState(v.startedOn ?? "");
  const [site, setSite] = useState(v.siteId ?? "");
  const [team, setTeam] = useState(v.teamId ?? "");
  const [probation, setProbation] = useState(!!v.probationEnd);
  const [months, setMonths] = useState(String(v.probationMonths ?? 3));
  const [probEnd, setProbEnd] = useState(v.probationEnd ?? "");
  const [extraOpen, setExtraOpen] = useState(!!(v.probationEnd || v.apprentice || v.tags.length || v.systemAccessDate));
  const recalc = (s: string, m: string) => {
    if (s && m !== "custom") setProbEnd(probationEnd(s, Number(m)));
  };

  return (
    <form onSubmit={onSubmit} onChange={markDirty} className="grid gap-5" noValidate>
      <input type="hidden" name="id" value={v.id} />

      <Section title="Employment information">
        <div className="grid gap-4 md:grid-cols-2">
          <LabeledField label="Employment type" required error={fe.employmentType}>
            <span className="flex h-10 items-center gap-5 text-[13px]">
              {Object.entries(EMPLOYMENT_TYPES).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2">
                  <input type="radio" name="employmentType" value={k} defaultChecked={v.employmentType === k} className="size-4 accent-[#0077ff]" />
                  {label}
                </label>
              ))}
            </span>
          </LabeledField>
          <label className="flex items-center gap-2 self-end pb-2.5 text-[13px] text-ink">
            <input type="checkbox" name="fixedTerm" checked={fixedTerm} onChange={(e) => setFixedTerm(e.target.checked)} className="size-4 accent-[#0077ff]" />
            Fixed-term employment
            <span title="Needs an end date. You'll be reminded before it ends; it never ends employment automatically.">
              <Info className="size-3.5 text-subtle" />
            </span>
          </label>
          <LabeledField label="Position / job title" required error={fe.jobTitle}>
            <input name="jobTitle" list="job-titles" defaultValue={v.jobTitle ?? ""} placeholder="e.g. Warehouse Team Lead" className={fieldClass} />
            <datalist id="job-titles">
              {jobTitles.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </LabeledField>
          <LabeledField label="Employment status" required error={fe.employmentStatus}>
            <select name="employmentStatus" defaultValue={v.employmentStatus} className={fieldClass}>
              {Object.entries(EMPLOYMENT_STATUSES).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </LabeledField>
          <LabeledField label="Employment start date" required error={fe.startDate}>
            <input
              name="startDate"
              type="date"
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                if (probation) recalc(e.target.value, months);
              }}
              className={fieldClass}
            />
          </LabeledField>
          <LabeledField label="Employment end date" required={fixedTerm} error={fe.endDate} help={fixedTerm ? "Required for fixed-term employment." : "Optional for ongoing employment."}>
            <input name="endDate" type="date" min={start || undefined} defaultValue={v.endDate ?? ""} className={fieldClass} />
          </LabeledField>
        </div>
      </Section>

      <Section title="Workplace & reporting">
        <div className="grid gap-4 md:grid-cols-2">
          <LabeledField label="Primary site" required error={fe.siteId}>
            <select name="siteId" value={site} onChange={(e) => setSite(e.target.value)} className={fieldClass}>
              <option value="">Select site</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </LabeledField>
          <LabeledField label="Additional work sites">
            <MultiPick name="additionalSiteIds" options={sites} selected={v.additionalSiteIds} exclude={site} />
          </LabeledField>
          <LabeledField label="Department / team">
            <select name="teamId" value={team} onChange={(e) => setTeam(e.target.value)} className={fieldClass}>
              <option value="">No team</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </LabeledField>
          <LabeledField label="Additional teams">
            <MultiPick name="additionalTeamIds" options={teams} selected={v.additionalTeamIds} exclude={team} />
          </LabeledField>
          <LabeledField label="Reporting manager" error={fe.managerId}>
            <select name="managerId" defaultValue={v.managerId ?? ""} className={fieldClass}>
              <option value="">No manager</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </LabeledField>
          <LabeledField label="Secondary manager">
            <select name="secondaryManagerId" defaultValue={v.secondaryManagerId ?? ""} className={fieldClass}>
              <option value="">Select manager</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </LabeledField>
        </div>
      </Section>

      <section className="overflow-hidden rounded-card border border-line bg-white">
        <button type="button" onClick={() => setExtraOpen(!extraOpen)} aria-expanded={extraOpen} className="flex w-full items-center gap-2 bg-pale/60 px-5 py-2.5 text-left">
          <span className="text-[13px] font-semibold text-navy">Additional employment details</span>
          <span className="text-[11px] text-subtle">(optional)</span>
          <span className="flex-1" />
          <ChevronDown className={`size-4 text-navy transition ${extraOpen ? "rotate-180" : ""}`} />
        </button>
        <div className={extraOpen ? "grid gap-4 p-5 md:grid-cols-2" : "hidden"}>
          <div className="grid gap-3">
            <label className="flex items-center gap-2 text-[13px] text-ink">
              <input
                type="checkbox"
                name="probation"
                checked={probation}
                onChange={(e) => {
                  setProbation(e.target.checked);
                  if (e.target.checked) recalc(start, months);
                }}
                className="size-4 accent-[#0077ff]"
              />
              Probation period
            </label>
            <div className="grid grid-cols-2 gap-3">
              <LabeledField label="Probation length">
                <select
                  name="probationMonths"
                  disabled={!probation}
                  value={months}
                  onChange={(e) => {
                    setMonths(e.target.value);
                    recalc(start, e.target.value);
                  }}
                  className={fieldClass}
                >
                  {PROBATION_MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {m} month{m === 1 ? "" : "s"}
                    </option>
                  ))}
                  <option value="custom">Custom</option>
                </select>
              </LabeledField>
              <LabeledField label="Probation end date" error={fe.probationEnd}>
                <input name="probationEnd" type="date" disabled={!probation} value={probEnd} onChange={(e) => setProbEnd(e.target.value)} className={fieldClass} />
              </LabeledField>
            </div>
          </div>
          <label className="flex items-center gap-2 self-start pt-0.5 text-[13px] text-ink">
            <input type="checkbox" name="apprentice" defaultChecked={v.apprentice} className="size-4 accent-[#0077ff]" />
            Apprentice / trainee
          </label>
          <LabeledField label="Employment tags" help="Separate with commas. Tags group people for filters and messages; they aren't qualifications or permissions.">
            <input name="tags" list="tag-options" defaultValue={v.tags.join(", ")} placeholder="e.g. Leadership, First Aid" className={fieldClass} />
            <datalist id="tag-options">
              {tagOptions.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </LabeledField>
          <LabeledField label="System access date" error={fe.systemAccessDate} help="When they can start using ShiftNovi. Defaults to the start date.">
            <input name="systemAccessDate" type="date" defaultValue={v.systemAccessDate ?? ""} className={fieldClass} />
          </LabeledField>
          <LabeledField label="Changes take effect from" help="Kept in the employment history.">
            <input name="effectiveDate" type="date" defaultValue={today} className={fieldClass} />
          </LabeledField>
        </div>
      </section>

      {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
      <FormActions cancelHref="/people" pending={pending} />
    </form>
  );
}
