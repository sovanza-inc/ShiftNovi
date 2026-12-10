"use client";

import { useState } from "react";
import { ActionForm, Field, fieldClass } from "@/components/ui";
import { type FormTrigger, TRIGGERS } from "@/lib/forms/rules";
import { createAssignment } from "../../actions";

type Option = { value: string; label: string };
const KINDS = { everyone: "Everyone", people: "Specific people", role: "Role (job title)", site: "Site", team: "Team", employment_type: "Employment type" } as const;

/** §17 assignment: who (person, role, site, team, employment type or everyone), when, how often, and due days. */
export function AssignForm({ templateId, options, today }: { templateId: string; options: Record<Exclude<keyof typeof KINDS, "everyone">, Option[]>; today: string }) {
  const [kind, setKind] = useState<keyof typeof KINDS>("people");
  const [trigger, setTrigger] = useState<FormTrigger>("none");
  const choices = kind === "everyone" ? [] : options[kind];
  return (
    <ActionForm action={createAssignment.bind(null, templateId)} submit="Assign form">
      <Field label="Assign to">
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as keyof typeof KINDS)} className={fieldClass}>
          {Object.entries(KINDS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </Field>
      {kind !== "everyone" && (
        <fieldset className="grid max-h-56 gap-1.5 overflow-y-auto rounded-md border border-line p-3">
          <legend className="px-1 text-[11px] text-subtle">Choose one or more</legend>
          {choices.length ? (
            choices.map((o) => (
              <label key={o.value} className="flex items-center gap-2 text-xs text-ink">
                <input type="checkbox" name="values" value={o.value} className="size-4 accent-[#092d72]" /> {o.label}
              </label>
            ))
          ) : (
            <span className="text-xs text-subtle">Nothing to choose yet.</span>
          )}
        </fieldset>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="When it is created" help={TRIGGERS[trigger].help} className="col-span-2">
          <select name="trigger" value={trigger} onChange={(e) => setTrigger(e.target.value as FormTrigger)} className={fieldClass}>
            {Object.entries(TRIGGERS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </Field>
        {trigger === "none" && (
          <Field label="How often">
            <select name="recurrence" defaultValue="once" className={fieldClass}>
              <option value="once">Once</option>
              <option value="daily">Every day</option>
              <option value="weekly">Every week</option>
              <option value="monthly">Every month</option>
            </select>
          </Field>
        )}
        <Field label="Due (days after start)">
          <input name="dueDays" type="number" min={0} max={365} defaultValue={7} className={fieldClass} />
        </Field>
        <Field label="Starts">
          <input name="startDate" type="date" defaultValue={today} className={fieldClass} />
        </Field>
        <Field label="Ends (optional)">
          <input name="endDate" type="date" className={fieldClass} />
        </Field>
      </div>
    </ActionForm>
  );
}
