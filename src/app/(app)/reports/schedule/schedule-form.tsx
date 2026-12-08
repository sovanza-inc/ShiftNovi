"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { buttonClass, Card, fieldClass, FormMessage } from "@/components/ui";
import { saveSchedule, type ScheduleState } from "../actions";
import { frequencyLabel } from "../shared";

const titles: Record<string, string> = {
  timesheet: "Timesheet",
  attendance: "Attendance",
  leave: "Leave",
  labour: "Labour cost",
  late: "Late arrivals",
  absent: "Absences",
  missing: "Missing punches",
  forms: "Forms",
  payroll: "Payroll readiness",
};

export type ScheduleInitial = { id?: string; name: string; type: string; site: string; verify: string; frequency: string; sendAt: string; recipients: string };

/** P3: delivery settings with a live preview of the email recipients get. */
export function ScheduleForm({ initial, sites, del }: { initial: ScheduleInitial; sites: { id: string; name: string }[]; del?: React.ReactNode }) {
  const [state, action, pending] = useActionState<ScheduleState, FormData>(saveSchedule, {});
  const [v, setV] = useState(initial);
  const set = (k: keyof ScheduleInitial) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  const site = sites.find((s) => s.id === v.site)?.name ?? "All sites";

  return (
    <form action={action} className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <Card className="p-6">
        <h2 className="mb-4 text-[15px] font-semibold">Delivery settings</h2>
        {v.id && <input type="hidden" name="id" value={v.id} />}
        <div className="grid gap-4">
          <label className="grid gap-1.5 text-xs text-ink">
            Report name
            <input name="name" value={v.name} onChange={set("name")} required className={fieldClass} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-xs text-ink">
              Report
              <select name="type" value={v.type} onChange={set("type")} className={fieldClass}>
                {Object.entries(titles).map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-xs text-ink">
              Site
              <select name="site" value={v.site} onChange={set("site")} className={fieldClass}>
                <option value="">All sites</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {v.type === "attendance" && (
            <label className="grid gap-1.5 text-xs text-ink">
              Verification
              <select name="verify" value={v.verify} onChange={set("verify")} className={fieldClass}>
                <option value="">All methods</option>
                <option value="biometric">Face or fingerprint</option>
                <option value="weak">Card or password (weak)</option>
                <option value="location">Browser or app location</option>
                <option value="manual">Manager edits</option>
              </select>
            </label>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-xs text-ink">
              Frequency
              <select name="frequency" value={v.frequency} onChange={set("frequency")} className={fieldClass}>
                <option value="none">Save only (no email)</option>
                <option value="weekly:1">Weekly · every Monday</option>
                <option value="weekly:5">Weekly · every Friday</option>
                <option value="fortnightly:1">Fortnightly · after each pay period</option>
              </select>
            </label>
            <label className="grid gap-1.5 text-xs text-ink">
              Time (Australia/Sydney)
              <input type="time" name="sendAt" value={v.sendAt} onChange={set("sendAt")} disabled={v.frequency === "none"} className={fieldClass} />
              {v.frequency === "none" && <input type="hidden" name="sendAt" value={v.sendAt} />}
            </label>
          </div>
          <label className="grid gap-1.5 text-xs text-ink">
            Recipients
            <input
              name="recipients"
              value={v.recipients}
              onChange={set("recipients")}
              placeholder="ops@example.com.au, finance@example.com.au"
              disabled={v.frequency === "none"}
              className={fieldClass}
            />
            {v.frequency === "none" && <input type="hidden" name="recipients" value="" />}
            <span className="text-[11px] text-subtle">Separate addresses with commas. Up to 10.</span>
          </label>
          <div className="rounded-lg bg-canvas p-4 text-xs">
            <p className="font-semibold text-ink">Recipients get what you can see</p>
            <p className="mt-1 text-subtle">Each delivery includes only the sites and records the report owner is allowed to view.</p>
          </div>
          {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={pending} className={buttonClass.primary}>
              {pending ? "Saving…" : v.frequency === "none" ? "Save report" : "Save schedule"}
            </button>
            <Link href="/reports" className={buttonClass.secondary}>
              Cancel
            </Link>
            <span className="flex-1" />
            {del}
          </div>
        </div>
      </Card>
      <Card className="p-6">
        <Bell className="size-5 text-navy" strokeWidth={1.75} />
        <h2 className="mt-3 text-[15px] font-semibold">Email preview</h2>
        <div className="mt-3 grid gap-3 text-xs leading-5 text-ink/80">
          <p className="font-semibold text-ink">ShiftNovi · {v.name || "Untitled report"}</p>
          <p>Hi team,</p>
          <p>
            Your {frequencyLabel(v.frequency, v.sendAt).toLowerCase().split(" · ")[0]} {titles[v.type].toLowerCase()} report is attached.
          </p>
          <p>
            Sites: {site}
            <br />
            Period: {v.frequency.startsWith("fortnightly") ? "The pay period that just ended" : "The current pay period"}
            <br />
            Format: CSV (opens in Excel)
          </p>
          <p>— ShiftNovi</p>
        </div>
        <p className="mt-4 rounded-md bg-warning-soft px-3 py-2 text-[11px] text-warning">
          Email delivery starts once an email service is connected. Until then the schedule is saved and you can run the report any time.
        </p>
      </Card>
    </form>
  );
}
