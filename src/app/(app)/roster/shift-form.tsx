"use client";

import { useActionState } from "react";
import { buttonClass, fieldClass, FormMessage } from "@/components/ui";
import { saveShift, type ShiftFormState } from "./actions";

export type ShiftFormProps = {
  week: string;
  filter: string;
  days: { value: string; label: string }[];
  sites: { id: string; name: string }[];
  staff: { id: string; name: string; siteId: string | null }[];
  initial: { id?: string; day: string; siteId: string; employeeId: string; start: string; end: string; breakMinutes: number; role: string };
};

/** R2 shift editor: saved as a draft; staff only see it once the roster is published. */
export function ShiftForm({ week, filter, days, sites, staff, initial }: ShiftFormProps) {
  const [state, action, pending] = useActionState<ShiftFormState, FormData>(saveShift, {});
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="week" value={week} />
      <input type="hidden" name="filter" value={filter} />
      {initial.id && <input type="hidden" name="id" value={initial.id} />}
      <label className="grid gap-1.5 text-xs text-ink">
        Employee
        <select name="employeeId" defaultValue={initial.employeeId} className={fieldClass}>
          <option value="">Open shift (anyone can claim)</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-xs text-ink">
          Day
          <select name="day" defaultValue={initial.day} className={fieldClass}>
            {days.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-xs text-ink">
          Site
          <select name="siteId" defaultValue={initial.siteId} className={fieldClass}>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <label className="grid gap-1.5 text-xs text-ink">
          Start
          <input type="time" name="start" defaultValue={initial.start} required className={fieldClass} />
        </label>
        <label className="grid gap-1.5 text-xs text-ink">
          End
          <input type="time" name="end" defaultValue={initial.end} required className={fieldClass} />
        </label>
        <label className="grid gap-1.5 text-xs text-ink">
          Break (min)
          <input type="number" name="breakMinutes" min={0} max={180} step={5} defaultValue={initial.breakMinutes} className={fieldClass} />
        </label>
      </div>
      <label className="grid gap-1.5 text-xs text-ink">
        Role
        <input name="role" defaultValue={initial.role} placeholder="e.g. Cleaner" className={fieldClass} />
      </label>
      {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
      <button type="submit" disabled={pending} className={`${buttonClass.primary} h-10`}>
        {pending ? "Saving…" : initial.id ? "Save changes" : "Add shift"}
      </button>
      <p className="text-[11px] text-subtle">Saved as a draft. Staff see it after you publish the roster.</p>
    </form>
  );
}
