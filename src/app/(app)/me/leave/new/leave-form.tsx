"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { buttonClass } from "@/components/ui";
import { type LeaveFormState, requestLeave } from "../actions";

const field = "h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/15";
const STANDARD_DAY_H = 7.6;

export type LeaveFormProps = {
  today: string;
  minDate: string;
  types: { id: string; name: string; tracksBalance: boolean; balance: number | null }[];
  /** Published shifts as local date + paid hours, for the clash warning and the hours estimate. */
  shifts: { day: string; hours: number; label: string }[];
};

function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** EW8: the estimate here mirrors the server rule (rostered hours, else 7.6 h on weekdays); the server has the final say. */
export function LeaveForm({ today, minDate, types, shifts }: LeaveFormProps) {
  const [state, action, pending] = useActionState<LeaveFormState, FormData>(requestLeave, {});
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  const [start, setStart] = useState(addDays(today, 7));
  const [end, setEnd] = useState(addDays(today, 7));
  const [partDay, setPartDay] = useState(false);
  const [partHours, setPartHours] = useState("4");

  const type = types.find((t) => t.id === typeId);
  const valid = start && end && end >= start;
  let hours = 0;
  const clashes: string[] = [];
  if (valid) {
    for (let d = start, n = 0; d <= end && n < 366; d = addDays(d, 1), n++) {
      const onDay = shifts.filter((s) => s.day === d);
      clashes.push(...onDay.map((s) => s.label));
      hours += onDay.length ? onDay.reduce((x, s) => x + s.hours, 0) : [0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()) ? 0 : STANDARD_DAY_H;
    }
    if (partDay && start === end) hours = Math.min(Number(partHours) || 0, hours || STANDARD_DAY_H);
  }
  const after = type?.tracksBalance && type.balance != null ? type.balance - hours : null;

  return (
    <form action={action} className="grid gap-4">
      <label className="grid gap-1.5 text-xs text-ink">
        Leave type
        <select name="leaveTypeId" value={typeId} onChange={(e) => setTypeId(e.target.value)} className={field}>
          {types.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-xs text-ink">
          Start date
          <input
            type="date"
            name="startDate"
            min={minDate}
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              if (e.target.value > end) setEnd(e.target.value);
            }}
            required
            className={field}
          />
        </label>
        <label className="grid gap-1.5 text-xs text-ink">
          End date
          <input type="date" name="endDate" min={start || minDate} value={end} onChange={(e) => setEnd(e.target.value)} required className={field} />
        </label>
      </div>
      {start === end && (
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-xs text-ink">
            <input type="checkbox" name="partDay" checked={partDay} onChange={(e) => setPartDay(e.target.checked)} className="size-4 accent-[#092d72]" /> Part day
          </label>
          {partDay && (
            <label className="flex items-center gap-2 text-xs text-ink">
              Hours
              <input type="number" name="partHours" min={0.5} max={12} step={0.5} value={partHours} onChange={(e) => setPartHours(e.target.value)} className={`${field} w-24`} />
            </label>
          )}
        </div>
      )}
      <label className="grid gap-1.5 text-xs text-ink">
        Reason (optional)
        <input name="note" maxLength={300} placeholder="e.g. Family commitment" className={field} />
      </label>

      <div className="rounded-lg border border-line px-4 py-3.5 text-xs">
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <span className="text-subtle">
            This request: <b className="font-semibold text-ink">{valid ? `${hours.toFixed(1)} h` : "—"}</b>
          </span>
          {type?.tracksBalance && (
            <span className="text-subtle">
              Available balance: <b className="font-semibold text-ink">{type.balance != null ? `${type.balance.toFixed(1)} h` : "Not available"}</b>
            </span>
          )}
          {after != null && (
            <span className="text-subtle">
              After this request: <b className={after < 0 ? "font-semibold text-danger" : "font-semibold text-ink"}>{after.toFixed(1)} h</b>
            </span>
          )}
        </div>
        {valid && clashes.length > 0 && !partDay && (
          <p className="mt-2 text-warning">
            You’re rostered on {clashes.length === 1 ? "one shift" : `${clashes.length} shifts`} in these dates ({clashes.slice(0, 3).join(", ")}
            {clashes.length > 3 ? "…" : ""}). Your manager will arrange cover if they approve.
          </p>
        )}
        <p className="mt-2 text-subtle">Your manager checks the request and any roster impact before approving.</p>
      </div>

      {state.error && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-xs text-danger">
          {state.error}
        </p>
      )}
      <div className="flex gap-3">
        <button type="submit" disabled={pending || !valid} className={buttonClass.primary}>
          {pending ? "Sending…" : "Submit leave request"}
        </button>
        <Link href="/me/leave" className={buttonClass.secondary}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
