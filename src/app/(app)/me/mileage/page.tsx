import { Camera, MapPin } from "lucide-react";
import { ActionForm, Badge, buttonClass, Card, CardHeader, EmptyState, Field, fieldClass, NotLinked, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { dollars } from "@/lib/expenses/rules";
import { ACCEPT } from "@/lib/documents/rules";
import { fmtDay } from "@/lib/format";
import { kmText, listTrips, MAX_PHOTOS, mileageSettings, TRIP_STATUS, tripTotals, VEHICLE_TYPES } from "@/lib/mileage";
import { requireModule } from "@/lib/modules";
import { myEmployee } from "@/lib/people/employee";
import { submitTrip, withdrawTrip } from "./actions";

export const metadata = { title: "My mileage" };

/** Staff view of Mileage (spec §7.7): enter a trip with odometer readings and photos, and follow its status. */
export default async function MyMileagePage() {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "mileage");
  const today = ymdIn(new Date());
  const data = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return null;
    return { settings: await mileageSettings(tx, active.tenantId), trips: await listTrips(tx, { employeeId: me.e.id }) };
  });
  if (!data) return <NotLinked />;
  const t = tripTotals(data.trips);

  return (
    <>
      <PageHeader
        title="My mileage"
        meta={t.submitted.count ? `${t.submitted.count} trip${t.submitted.count === 1 ? "" : "s"} awaiting approval (${kmText(t.submitted.tenthKm)})` : "Claim kilometres you drove for work"}
      />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="overflow-hidden">
          <CardHeader title="Your trips" />
          {data.trips.length === 0 ? (
            <EmptyState
              icon={<MapPin className="size-5" />}
              title="No trips yet"
              detail="Enter your first trip with the form. Your manager will approve it and the reimbursement is worked out for you."
            />
          ) : (
            <ul className="border-t border-line-soft">
              {data.trips.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start gap-3 border-b border-line-soft px-4 py-3 text-[13px] last:border-0">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">
                      {r.fromPlace} to {r.toPlace}
                    </span>
                    <span className="text-xs text-subtle">
                      {fmtDay(r.tripDate)} · {r.purpose} · {VEHICLE_TYPES[r.vehicleType]}
                      {r.photos > 0 && (
                        <span className="ml-2 inline-flex items-center gap-0.5">
                          <Camera className="size-3" /> {r.photos}
                        </span>
                      )}
                    </span>
                    {(r.status === "rejected" || r.status === "correction_requested") && r.decisionNote && (
                      <span className={`mt-1 block text-xs ${r.status === "rejected" ? "text-danger" : "text-warning"}`}>
                        {r.status === "rejected" ? "Rejected" : "Changes requested"}: {r.decisionNote}
                      </span>
                    )}
                  </span>
                  <span className="text-right">
                    <span className="block font-semibold text-ink">{kmText(r.tenthKm)}</span>
                    <span className="text-xs text-subtle">{r.vehicleType === "personal" ? dollars(r.amountCents) : "No reimbursement"}</span>
                  </span>
                  <Badge tone={TRIP_STATUS[r.status].tone}>{TRIP_STATUS[r.status].label}</Badge>
                  {(r.status === "submitted" || r.status === "correction_requested") && (
                    <form action={withdrawTrip.bind(null, r.id)}>
                      <button className={buttonClass.secondary}>Withdraw</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="New trip" />
          <div className="border-t border-line-soft p-4">
            <ActionForm action={submitTrip} submit="Submit trip">
              <Field label="Date">
                <input name="date" type="date" max={today} defaultValue={today} className={fieldClass} />
              </Field>
              <Field label="From">
                <input name="fromPlace" maxLength={100} placeholder="e.g. Head Office" className={fieldClass} />
              </Field>
              <Field label="To">
                <input name="toPlace" maxLength={100} placeholder="e.g. Parramatta site" className={fieldClass} />
              </Field>
              <Field label="Purpose">
                <input name="purpose" maxLength={200} placeholder="e.g. Site inspection" className={fieldClass} />
              </Field>
              <Field label="Vehicle">
                <select name="vehicleType" className={fieldClass} defaultValue="personal">
                  {Object.entries(VEHICLE_TYPES).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Registration (optional)">
                <input name="registration" maxLength={12} className={fieldClass} />
              </Field>
              <Field label="Kilometres">
                <input name="km" type="number" min="0.1" step="0.1" inputMode="decimal" className={fieldClass} />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Odometer start">
                  <input name="odoStart" type="number" min="0" step="1" inputMode="numeric" className={fieldClass} />
                </Field>
                <Field label="Odometer finish">
                  <input name="odoEnd" type="number" min="0" step="1" inputMode="numeric" className={fieldClass} />
                </Field>
              </div>
              <p className="text-[11px] text-subtle">Leave the kilometres blank to use the difference between the odometer readings.</p>
              <Field label={`Odometer photos (up to ${MAX_PHOTOS})${data.settings.photoRequired ? "" : ", optional"}`}>
                <input name="photo" type="file" multiple accept={ACCEPT} className="text-xs" />
              </Field>
              <p className="text-[11px] text-subtle">Personal vehicles are reimbursed at {data.settings.ratePerKm} cents per km. Company vehicle trips are recorded but not paid.</p>
            </ActionForm>
          </div>
        </Card>
      </div>
    </>
  );
}
