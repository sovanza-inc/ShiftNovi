"use client";

import { useActionState } from "react";
import { buttonClass } from "@/components/ui";
import { type PunchFormState, savePunch } from "../actions";

const field = "h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/15";

export type PunchFormProps = {
  employeeId: string;
  period: string;
  days: { value: string; label: string }[];
  initial: { punchId?: string; type: string; day: string; time: string };
};

/** T4: add or correct a punch. The reason is required and stays in the audit trail with the original evidence. */
export function PunchForm({ employeeId, period, days, initial }: PunchFormProps) {
  const [state, action, pending] = useActionState<PunchFormState, FormData>(savePunch, {});
  const editing = !!initial.punchId;
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="employeeId" value={employeeId} />
      <input type="hidden" name="period" value={period} />
      {editing && <input type="hidden" name="punchId" value={initial.punchId} />}
      <label className="grid gap-1.5 text-xs text-ink">
        Punch
        <select name="type" defaultValue={initial.type} className={field}>
          <option value="in">Clock in</option>
          <option value="break_start">Break start</option>
          <option value="break_end">Break end</option>
          <option value="out">Clock out</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1.5 text-xs text-ink">
          Day
          <select name="day" defaultValue={initial.day} className={field}>
            {days.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-xs text-ink">
          Time
          <input type="time" name="time" defaultValue={initial.time} required className={field} />
        </label>
      </div>
      <label className="grid gap-1.5 text-xs text-ink">
        Reason
        <textarea
          name="reason"
          required
          minLength={5}
          rows={3}
          placeholder="e.g. Supervisor confirmed they left at 17:00; the terminal was busy."
          className="rounded-md border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/15"
        />
      </label>
      {state.error && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-xs text-danger">
          {state.error}
        </p>
      )}
      <button type="submit" name="intent" value={editing ? "edit" : "add"} disabled={pending} className={`${buttonClass.primary} h-10`}>
        {pending ? "Saving…" : editing ? "Save correction" : "Add punch"}
      </button>
      {editing && (
        <button type="submit" name="intent" value="remove" disabled={pending} className="h-10 rounded-md text-[13px] font-medium text-danger hover:bg-danger-soft disabled:opacity-60">
          Remove punch (duplicate or mistake)
        </button>
      )}
      <p className="text-[11px] leading-4 text-subtle">
        {editing ? "The original punch is kept as evidence and marked as replaced." : "Added as a manual punch."} The timesheet needs approving again after any change.
      </p>
    </form>
  );
}
