import { Camera, Factory } from "lucide-react";
import { ActionForm, Badge, buttonClass, Card, CardHeader, EmptyState, Field, fieldClass, NotLinked, PageHeader, textareaClass } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { ACCEPT } from "@/lib/documents/rules";
import { dollars } from "@/lib/expenses/rules";
import { fmtDay } from "@/lib/format";
import { requireModule } from "@/lib/modules";
import { myEmployee } from "@/lib/people/employee";
import { listActivities, listRecords, MAX_PHOTOS, PRODUCTION_STATUS, qtyText, totals } from "@/lib/production";
import { submitRecord, withdrawRecord } from "./actions";

export const metadata = { title: "My production" };

/** Staff view of Production (spec §7.8): record completed work against an activity and follow its approval. */
export default async function MyProductionPage() {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "production");
  const today = ymdIn(new Date());
  const data = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return null;
    return { activities: await listActivities(tx, { onlyActive: true }), records: await listRecords(tx, { employeeId: me.e.id }) };
  });
  if (!data) return <NotLinked />;
  const t = totals(data.records);

  return (
    <>
      <PageHeader title="My production" meta={t.submitted.count ? `${t.submitted.count} record${t.submitted.count === 1 ? "" : "s"} awaiting approval` : "Record the work you completed"} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="overflow-hidden">
          <CardHeader title="Your records" />
          {data.records.length === 0 ? (
            <EmptyState icon={<Factory className="size-5" />} title="Nothing recorded yet" detail="Record completed work with the form. Your manager will approve it." />
          ) : (
            <ul className="border-t border-line-soft">
              {data.records.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start gap-3 border-b border-line-soft px-4 py-3 text-[13px] last:border-0">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">
                      {qtyText(r.hundredths)} {r.unit} · {r.activity}
                    </span>
                    <span className="text-xs text-subtle">
                      {fmtDay(r.workDate)}
                      {r.jobRef ? ` · ${r.jobRef}` : ""}
                      {r.photos > 0 && (
                        <span className="ml-2 inline-flex items-center gap-0.5">
                          <Camera className="size-3" /> {r.photos}
                        </span>
                      )}
                    </span>
                    {r.status === "rejected" && r.decisionNote && <span className="mt-1 block text-xs text-danger">Rejected: {r.decisionNote}</span>}
                  </span>
                  {r.rateCents !== null && <span className="font-semibold text-ink">{dollars(r.amountCents)}</span>}
                  <Badge tone={PRODUCTION_STATUS[r.status].tone}>{PRODUCTION_STATUS[r.status].label}</Badge>
                  {r.status === "submitted" && (
                    <form action={withdrawRecord.bind(null, r.id)}>
                      <button className={buttonClass.secondary}>Withdraw</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Record work" />
          <div className="border-t border-line-soft p-4">
            {data.activities.length === 0 ? (
              <p className="text-xs text-subtle">No production activities are set up yet. Ask your manager.</p>
            ) : (
              <ActionForm action={submitRecord} submit="Submit">
                <Field label="Activity">
                  <select name="activityId" className={fieldClass} defaultValue="">
                    <option value="" disabled>
                      Choose…
                    </option>
                    {data.activities.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.unit})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Date">
                  <input name="date" type="date" max={today} defaultValue={today} className={fieldClass} />
                </Field>
                <Field label="Quantity completed">
                  <input name="quantity" type="number" min="0.01" step="0.01" inputMode="decimal" className={fieldClass} />
                </Field>
                <Field label="Job or task reference (optional)">
                  <input name="jobRef" maxLength={60} className={fieldClass} />
                </Field>
                <Field label="Note (optional)">
                  <textarea name="note" rows={2} maxLength={300} className={textareaClass} />
                </Field>
                <Field label={`Evidence (up to ${MAX_PHOTOS}, optional)`}>
                  <input name="photo" type="file" multiple accept={ACCEPT} className="text-xs" />
                </Field>
                <p className="text-[11px] text-subtle">On a phone you can take a photo. JPG, PNG, HEIC or PDF, up to 10 MB each.</p>
              </ActionForm>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
