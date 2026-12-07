"use client";

import { cn } from "@/components/ui";
import { type ClockPolicy, POLICY_SETTINGS } from "@/lib/mobile/rules";

/**
 * Clock-in / clock-out settings table (lead spec §5–6), shared by the organisation defaults (Mobile Apps) and a person's
 * custom settings. Inputs post as "in.gps", "out.geofence", … and "breaks". Geofence needs GPS, so it's off without it.
 */
export function PolicyTable({ value, onChange, disabled }: { value: ClockPolicy; onChange: (p: ClockPolicy) => void; disabled?: boolean }) {
  const set = (dir: "in" | "out", key: keyof ClockPolicy["in"], on: boolean) => {
    const next = { ...value[dir], [key]: on };
    if (key === "gps" && !on) next.geofence = false;
    onChange({ ...value, [dir]: next });
  };
  return (
    <div className="grid gap-4">
      <table className="w-full max-w-xl text-[13px]">
        <thead>
          <tr className="border-b border-line text-left text-xs text-subtle">
            <th className="py-2 font-medium">Setting</th>
            <th className="w-24 py-2 text-center font-medium">Clock-In</th>
            <th className="w-24 py-2 text-center font-medium">Clock-Out</th>
          </tr>
        </thead>
        <tbody>
          {POLICY_SETTINGS.map((s) => (
            <tr key={s.key} className="border-b border-line-soft">
              <td className="py-2.5 text-ink">
                {s.label}
                <span className="block text-[11px] text-subtle">{s.help}</span>
              </td>
              {(["in", "out"] as const).map((dir) => (
                <td key={dir} className="text-center">
                  <input
                    type="checkbox"
                    name={`${dir}.${s.key}`}
                    aria-label={`${s.label} on ${dir === "in" ? "clock-in" : "clock-out"}`}
                    checked={value[dir][s.key]}
                    disabled={disabled || (s.key === "geofence" && !value[dir].gps)}
                    onChange={(e) => set(dir, s.key, e.target.checked)}
                    className="size-4 accent-[#092d72] disabled:opacity-50"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <label className={cn("flex items-start gap-2.5 text-[13px] text-ink", disabled && "opacity-70")}>
        <input type="checkbox" name="breaks" checked={value.breaks} disabled={disabled} onChange={(e) => onChange({ ...value, breaks: e.target.checked })} className="mt-0.5 size-4 accent-[#092d72]" />
        <span>
          Allow breaks (start / end)
          <span className="block text-[11px] text-subtle">Paid or unpaid breaks and break rules come from Pay Conditions, not from here.</span>
        </span>
      </label>
    </div>
  );
}
