import { ActionForm, Badge, buttonClass, Card, CardHeader, Field, fieldClass, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { listActivities } from "@/lib/production";
import { SettingsTabs } from "../tabs";
import { addActivity, setActivityActive, setActivityRate } from "./actions";

export const metadata = { title: "Production settings" };

/** Production activities: what is counted and what it pays per unit. */
export default async function ProductionSettingsPage() {
  const { active } = await requireRole("admin");
  const activities = await withTenant(active.tenantId, (tx) => listActivities(tx));

  return (
    <>
      <PageHeader title="Production" meta="What people can record, and what each unit pays." />
      <SettingsTabs current="/settings/production" role={active.role} />
      <div className="grid max-w-3xl gap-5">
        <Card>
          <CardHeader title="Activities" />
          {activities.length === 0 ? (
            <p className="border-t border-line-soft px-4 py-4 text-xs text-subtle">No activities yet. Add one below so staff can record work.</p>
          ) : (
            <ul className="border-t border-line-soft">
              {activities.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-2.5 text-[13px] text-ink last:border-0">
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{a.name}</span> <span className="text-xs text-subtle">counted in {a.unit}</span>
                  </span>
                  {!a.active && <Badge tone="neutral">Hidden</Badge>}
                  <form action={setActivityRate.bind(null, a.id)} className="flex items-center gap-1.5">
                    <label className="text-xs text-subtle" htmlFor={`rate-${a.id}`}>
                      $ per unit
                    </label>
                    <input id={`rate-${a.id}`} name="rate" type="number" min="0" step="0.0001" defaultValue={a.rateCents === null ? "" : a.rateCents / 100} className={`${fieldClass} w-24`} />
                    <button className={buttonClass.secondary}>Save</button>
                  </form>
                  <form action={setActivityActive.bind(null, a.id, !a.active)}>
                    <button className={buttonClass.secondary}>{a.active ? "Hide" : "Show"}</button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-line-soft p-4">
            <ActionForm action={addActivity} submit="Add activity">
              <Field label="Name">
                <input name="name" maxLength={60} placeholder="e.g. Rooms cleaned" className={`${fieldClass} max-w-sm`} />
              </Field>
              <Field label="What is counted">
                <input name="unit" maxLength={20} placeholder="e.g. rooms" className={`${fieldClass} max-w-48`} />
              </Field>
              <Field label="Rate in dollars per unit (optional)">
                <input name="rate" type="number" min="0" step="0.0001" className={`${fieldClass} max-w-48`} />
              </Field>
              <p className="text-[11px] text-subtle">Leave the rate blank when the work is recorded but not paid by the piece. Changing a rate only affects records submitted afterwards.</p>
            </ActionForm>
          </div>
        </Card>
      </div>
    </>
  );
}
