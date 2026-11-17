import { eq } from "drizzle-orm";
import { CircleHelp } from "lucide-react";
import { ActionForm, buttonClass, Card, fieldClass, InfoCard, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { tenants } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { DEFAULT_TIMESHEET_RULES, timesheetRules } from "@/lib/settings";
import { resetRules, saveRules } from "../actions";
import { SettingsTabs } from "../tabs";

export const metadata = { title: "Timesheet rules" };

/** Figma S7: the rules the timesheet engine applies (lib/timesheet-calc.ts). */
export default async function RulesPage() {
  const { active } = await requireRole("manager");
  const admin = active.role === "admin";
  const [t] = await withTenant(active.tenantId, (tx) => tx.select({ rules: tenants.timesheetRules }).from(tenants).where(eq(tenants.id, active.tenantId)));
  const r = timesheetRules(t.rules);
  const d = DEFAULT_TIMESHEET_RULES;

  const select = (name: keyof typeof r, label: string, options: [number, string][], help: string) => (
    <label className="grid gap-1.5 text-xs text-ink">
      {label}
      <select name={name} defaultValue={r[name]} disabled={!admin} className={fieldClass}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
            {v === d[name] ? " (default)" : ""}
          </option>
        ))}
      </select>
      <span className="text-[11px] text-subtle">{help}</span>
    </label>
  );
  const fields = (
    <>
      {select(
        "roundingMin",
        "Round punches to",
        [
          [0, "Exact time"],
          [1, "Nearest minute"],
          [5, "Nearest 5 minutes"],
          [6, "Nearest 6 minutes"],
          [10, "Nearest 10 minutes"],
          [15, "Nearest 15 minutes"],
        ],
        "Only for the calculation. The original punch time is kept as evidence.",
      )}
      {select(
        "earlyStartMin",
        "Early clock-ins count from the rostered start",
        [
          [0, "Off: count from the punch"],
          [15, "Up to 15 minutes early"],
          [30, "Up to 30 minutes early"],
          [60, "Up to 60 minutes early"],
        ],
        "Stops early arrivals adding unapproved time.",
      )}
      {select(
        "autoBreakAfterH",
        "Deduct the rostered break when none was punched",
        [
          [0, "Always"],
          [4, "After 4 hours"],
          [5, "After 5 hours"],
          [6, "After 6 hours"],
        ],
        "Punched breaks are always used when there are any.",
      )}
      {select(
        "dailyOrdinaryH",
        "Ordinary hours on an unrostered day",
        [
          [7.6, "7.6 hours"],
          [8, "8 hours"],
          [7.5, "7.5 hours"],
          [10, "10 hours"],
        ],
        "On rostered days, ordinary hours are capped at the rostered hours.",
      )}
      {select(
        "minOvertimeMin",
        "Ignore daily overtime under",
        [
          [0, "Off: count every minute"],
          [6, "6 minutes"],
          [10, "10 minutes"],
          [15, "15 minutes"],
          [30, "30 minutes"],
        ],
        "Small overruns are treated as rounding.",
      )}
    </>
  );

  return (
    <>
      <PageHeader title="Timesheet rules" meta="Rounding, breaks and overtime classification." />
      <SettingsTabs current="/settings/rules" role={active.role} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="p-6">
          <h2 className="mb-4 text-[15px] font-semibold">Rounding, breaks and overtime</h2>
          {admin ? (
            <ActionForm
              action={saveRules}
              submit="Save rules"
              footer={
                <button formAction={resetRules} formNoValidate className={buttonClass.link}>
                  Reset to defaults
                </button>
              }
            >
              {fields}
            </ActionForm>
          ) : (
            <div className="grid gap-4">
              {fields}
              <p className="text-[11px] text-subtle">Only workspace admins can change these.</p>
            </div>
          )}
        </Card>
        <Card className="p-6">
          <h2 className="text-[15px] font-semibold">How hours are classified</h2>
          <ul className="mt-3 grid gap-2.5 text-xs leading-5 text-subtle">
            <li>Each day’s worked hours are split into ordinary hours (up to the rostered hours, or {r.dailyOrdinaryH} h when unrostered) and overtime.</li>
            <li>Changes apply to timesheets that aren’t approved yet. Approved and locked pay periods keep their hours.</li>
            <li>Overtime is sent to payroll as an overtime earnings line; the rate (for example 1.5×) is set in your payroll provider.</li>
          </ul>
        </Card>
      </div>
      <InfoCard icon={<CircleHelp className="size-4" />} title="Simple classification rules" className="mt-5">
        These settings classify ordinary hours and overtime. Modern Award penalty rates (weekends, public holidays, night shifts) are not calculated here.
      </InfoCard>
    </>
  );
}
