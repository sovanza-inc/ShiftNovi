import { ActionForm, Card, CardHeader, Field, fieldClass, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { mileageSettings } from "@/lib/mileage";
import { SettingsTabs } from "../tabs";
import { saveMileageSettings } from "./actions";

export const metadata = { title: "Mileage settings" };

/** Mileage rate, evidence rule and review alert. */
export default async function MileageSettingsPage() {
  const { active } = await requireRole("admin");
  const s = await withTenant(active.tenantId, (tx) => mileageSettings(tx, active.tenantId));

  return (
    <>
      <PageHeader title="Mileage" meta="How trips are paid and checked." />
      <SettingsTabs current="/settings/mileage" role={active.role} />
      <div className="grid max-w-3xl gap-5">
        <Card>
          <CardHeader title="Reimbursement and evidence" />
          <div className="border-t border-line-soft p-4">
            <ActionForm action={saveMileageSettings} submit="Save settings">
              <Field label="Rate for personal vehicles (cents per km)">
                <input name="ratePerKm" type="number" min="0.01" max="500" step="0.01" defaultValue={s.ratePerKm} className={`${fieldClass} max-w-40`} />
              </Field>
              <p className="text-[11px] text-subtle">
                Check this against the current rate your business pays. Each trip keeps the rate it was submitted at, so changing it only affects new trips. Company vehicle trips are recorded but not
                paid.
              </p>
              <label className="flex items-center gap-2 text-[13px] text-ink">
                <input name="photoRequired" type="checkbox" defaultChecked={s.photoRequired} className="size-4" /> Require an odometer photo with every trip
              </label>
              <Field label="Flag trips longer than (km)">
                <input name="longTripKm" type="number" min="10" max="2000" step="1" defaultValue={s.longTripKm} className={`${fieldClass} max-w-40`} />
              </Field>
              <p className="text-[11px] text-subtle">Longer trips, odometer mismatches and unusually large days show a warning to the person approving. Nothing is rejected automatically.</p>
            </ActionForm>
          </div>
        </Card>
      </div>
    </>
  );
}
