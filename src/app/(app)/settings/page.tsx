import { count, eq } from "drizzle-orm";
import { ActionForm, Card, fieldClass, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { payPeriodLocks, tenants } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { saveOrganisation } from "./actions";
import { SettingsTabs } from "./tabs";

export const metadata = { title: "Settings" };

const plans: Record<string, string> = { starter: "Starter", growth: "Growth", scale: "Scale" };

/** Figma S9: organisation details and workspace defaults. Admins edit; managers read. */
export default async function SettingsPage() {
  const { active } = await requireRole("manager");
  const admin = active.role === "admin";
  const [[t], [{ n: locks }]] = await withTenant(active.tenantId, (tx) =>
    sequential([tx.select().from(tenants).where(eq(tenants.id, active.tenantId)), tx.select({ n: count() }).from(payPeriodLocks)]),
  );

  const fields = (
    <>
      <label className="grid gap-1.5 text-xs text-ink">
        Organisation name
        <input name="name" defaultValue={t.name} required disabled={!admin} className={fieldClass} />
      </label>
      <label className="grid gap-1.5 text-xs text-ink">
        ABN
        <input name="abn" defaultValue={t.abn ?? ""} inputMode="numeric" placeholder="11 digits" disabled={!admin} className={fieldClass} />
      </label>
      <label className="grid gap-1.5 text-xs text-ink">
        Time zone
        <input value="Australia/Sydney" disabled className={fieldClass} readOnly />
        <span className="text-[11px] text-subtle">Times show in Sydney time. Per-site time zones (Adelaide, Perth) are planned.</span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-xs text-ink">
          Pay period
          <select name="payPeriodDays" defaultValue={t.payPeriodDays} disabled={!admin || locks > 0} className={fieldClass}>
            <option value={7}>Weekly</option>
            <option value={14}>Fortnightly</option>
          </select>
        </label>
        <label className="grid gap-1.5 text-xs text-ink">
          First pay period starts (Monday)
          <input type="date" name="payPeriodStart" defaultValue={t.payPeriodStart} disabled={!admin || locks > 0} className={fieldClass} />
        </label>
      </div>
      {/* Disabled inputs aren't submitted, so keep the current pay cycle when it's locked. */}
      {admin && locks > 0 && (
        <>
          <input type="hidden" name="payPeriodDays" value={t.payPeriodDays} />
          <input type="hidden" name="payPeriodStart" value={t.payPeriodStart} />
          <p className="-mt-2 text-[11px] text-subtle">The pay cycle is fixed once a pay period has been locked.</p>
        </>
      )}
      <label className="grid gap-1.5 text-xs text-ink">
        Week starts
        <input value="Monday" disabled className={fieldClass} readOnly />
      </label>
    </>
  );

  return (
    <>
      <PageHeader title="Organisation" meta="Workspace details and defaults for rosters and pay periods." />
      <SettingsTabs current="/settings" role={active.role} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="p-6">
          <h2 className="mb-4 text-[15px] font-semibold">Organisation details</h2>
          {admin ? (
            <ActionForm action={saveOrganisation} submit="Save changes">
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
          <h2 className="text-[15px] font-semibold">Workspace defaults</h2>
          <dl className="mt-3 text-xs">
            {[
              ["Currency", "AUD"],
              ["Country", "Australia"],
              ["Plan", plans[t.planCode ?? ""] ?? "—"],
              ["Branding", "ShiftNovi"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-line-soft py-3 last:border-0">
                <dt className="text-subtle">{k}</dt>
                <dd className="font-medium text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </>
  );
}
