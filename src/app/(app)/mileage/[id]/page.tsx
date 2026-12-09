import { Paperclip, TriangleAlert } from "lucide-react";
import { notFound } from "next/navigation";
import { BackLink, Badge, buttonClass, Card, DefinitionList, Field, Notice, PageHeader, textareaClass } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { dollars } from "@/lib/expenses/rules";
import { fmtDateTime, fmtDay } from "@/lib/format";
import { kmText, listTrips, loadTrip, mileageSettings, TRIP_STATUS, tripAlerts, VEHICLE_TYPES } from "@/lib/mileage";
import { requireModule } from "@/lib/modules";
import { decideTrip } from "../actions";

export const metadata = { title: "Mileage trip" };

export default async function TripPage({ params, searchParams }: PageProps<"/mileage/[id]">) {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "mileage");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await withTenant(active.tenantId, async (tx) => {
    const trip = await loadTrip(tx, id);
    if (!trip) return null;
    const settings = await mileageSettings(tx, active.tenantId);
    const mine = await listTrips(tx, { employeeId: trip.t.employeeId });
    return { trip, settings, mine };
  });
  if (!d) notFound();
  const { trip, settings } = d;
  const t = trip.t;
  const open = t.status === "submitted";
  // Warnings are for the reviewer only; they never reject anything.
  const others = d.mine.filter((m) => m.id !== t.id && (m.status === "approved" || m.status === "submitted")).map((m) => ({ date: m.tripDate, tenthKm: m.tenthKm }));
  const alerts = tripAlerts({ date: t.tripDate, tenthKm: t.tenthKm, odoStart: t.odoStart, odoEnd: t.odoEnd, photos: trip.attachments.length }, others, settings);

  return (
    <>
      <BackLink href="/mileage">Mileage</BackLink>
      <PageHeader
        title={`${kmText(t.tenthKm)} · ${t.fromPlace} to ${t.toPlace}`}
        meta={
          <span className="flex items-center gap-2">
            {trip.first} {trip.last} <Badge tone={TRIP_STATUS[t.status].tone}>{TRIP_STATUS[t.status].label}</Badge>
          </span>
        }
      />
      {sp.decided === "approved" && <Notice>Trip approved. {trip.first} has been notified.</Notice>}
      {sp.decided === "rejected" && <Notice>Trip rejected. {trip.first} has been notified.</Notice>}
      {sp.decided === "correction_requested" && <Notice>Changes requested. {trip.first} has been notified.</Notice>}
      {alerts.length > 0 && (
        <Card className="mb-5 border-warning/40 bg-warning/5 p-4">
          <p className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <TriangleAlert className="size-4 text-warning" aria-hidden /> Worth a look
          </p>
          <ul className="grid gap-1 text-[13px] text-ink">
            {alerts.map((a) => (
              <li key={a.text}>{a.text}</li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-subtle">These are prompts for you to check. Nothing is rejected automatically.</p>
        </Card>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid gap-5">
          <Card className="px-5 py-2">
            <DefinitionList
              items={[
                ["Purpose", t.purpose],
                ["Date", fmtDay(t.tripDate)],
                ["Vehicle", `${VEHICLE_TYPES[t.vehicleType]}${t.registration ? ` · ${t.registration}` : ""}`],
                ["Distance", kmText(t.tenthKm)],
                ["Odometer", t.odoStart !== null && t.odoEnd !== null ? `${t.odoStart.toLocaleString("en-AU")} to ${t.odoEnd.toLocaleString("en-AU")}` : "Not entered"],
                ["Reimbursement", t.vehicleType === "personal" ? `${dollars(t.amountCents)} at ${Number(t.rateCents)} cents per km` : "None (company vehicle)"],
                ["Submitted", fmtDateTime(t.createdAt)],
                ...(t.decidedAt ? ([[TRIP_STATUS[t.status].label, `${trip.decider ?? "—"}, ${fmtDateTime(t.decidedAt)}`]] as [string, string][]) : []),
                ...(t.decisionNote ? ([["Note", t.decisionNote]] as [string, string][]) : []),
              ]}
            />
          </Card>
          <Card className="p-5">
            <p className="mb-3 text-[13px] font-semibold text-ink">Odometer photos</p>
            {trip.attachments.length === 0 ? (
              <p className="text-xs text-warning">No photo was attached.</p>
            ) : (
              <ul className="grid gap-2">
                {trip.attachments.map((a) => (
                  <li key={a.id}>
                    <a href={`/mileage-files/${t.id}/${a.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
                      <Paperclip className="size-4" /> {a.name}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        {open && (
          <Card className="p-4">
            <p className="mb-2 text-[13px] font-semibold text-ink">Decision</p>
            <form className="grid gap-3">
              <Field label="Note (required to reject or ask for changes)">
                <textarea name="note" rows={3} className={textareaClass} />
              </Field>
              {sp.error === "note" && <p className="text-[11px] text-danger">Add a short reason so {trip.first} knows what to fix.</p>}
              <div className="flex flex-wrap gap-2">
                <button formAction={decideTrip.bind(null, t.id, "approved")} className={buttonClass.primary}>
                  Approve
                </button>
                <button formAction={decideTrip.bind(null, t.id, "correction_requested")} className={buttonClass.secondary}>
                  Ask for changes
                </button>
                <button formAction={decideTrip.bind(null, t.id, "rejected")} className={buttonClass.danger}>
                  Reject
                </button>
              </div>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
