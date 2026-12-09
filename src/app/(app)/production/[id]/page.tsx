import { Paperclip, TriangleAlert } from "lucide-react";
import { notFound } from "next/navigation";
import { BackLink, Badge, buttonClass, Card, DefinitionList, Field, Notice, PageHeader, textareaClass } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { dollars } from "@/lib/expenses/rules";
import { fmtDateTime, fmtDay } from "@/lib/format";
import { requireModule } from "@/lib/modules";
import { listRecords, loadRecord, PRODUCTION_STATUS, qtyText, usualAlert } from "@/lib/production";
import { decideRecord } from "../actions";

export const metadata = { title: "Production record" };

export default async function RecordPage({ params, searchParams }: PageProps<"/production/[id]">) {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "production");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await withTenant(active.tenantId, async (tx) => {
    const rec = await loadRecord(tx, id);
    if (!rec) return null;
    const mine = await listRecords(tx, { employeeId: rec.r.employeeId, activityId: rec.r.activityId });
    return { rec, mine };
  });
  if (!d) notFound();
  const { rec } = d;
  const r = rec.r;
  const open = r.status === "submitted";
  const alert = usualAlert(
    r.quantityHundredths,
    d.mine.filter((m) => m.id !== r.id && (m.status === "approved" || m.status === "submitted")).map((m) => m.hundredths),
    rec.unit,
  );

  return (
    <>
      <BackLink href="/production">Production</BackLink>
      <PageHeader
        title={`${qtyText(r.quantityHundredths)} ${rec.unit} · ${rec.activity}`}
        meta={
          <span className="flex items-center gap-2">
            {rec.first} {rec.last} <Badge tone={PRODUCTION_STATUS[r.status].tone}>{PRODUCTION_STATUS[r.status].label}</Badge>
          </span>
        }
      />
      {sp.decided === "approved" && <Notice>Record approved. {rec.first} has been notified.</Notice>}
      {sp.decided === "rejected" && <Notice>Record rejected. {rec.first} has been notified.</Notice>}
      {alert && (
        <Card className="mb-5 border-warning/40 bg-warning/5 p-4">
          <p className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            <TriangleAlert className="size-4 text-warning" aria-hidden /> Worth a look
          </p>
          <p className="text-[13px] text-ink">{alert}</p>
          <p className="mt-2 text-[11px] text-subtle">This is a prompt for you to check. Nothing is rejected automatically.</p>
        </Card>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid gap-5">
          <Card className="px-5 py-2">
            <DefinitionList
              items={[
                ["Activity", rec.activity],
                ["Quantity", `${qtyText(r.quantityHundredths)} ${rec.unit}`],
                ["Date", fmtDay(r.workDate)],
                ["Job or task reference", r.jobRef || "—"],
                ["Earnings", r.rateCents === null ? "No rate set for this activity" : `${dollars(r.amountCents)} at $${+(Number(r.rateCents) / 100).toFixed(4)} per unit`],
                ["Submitted", fmtDateTime(r.createdAt)],
                ...(r.note ? ([["Their note", r.note]] as [string, string][]) : []),
                ...(r.decidedAt ? ([[PRODUCTION_STATUS[r.status].label, `${rec.decider ?? "—"}, ${fmtDateTime(r.decidedAt)}`]] as [string, string][]) : []),
                ...(r.decisionNote ? ([["Reason", r.decisionNote]] as [string, string][]) : []),
              ]}
            />
          </Card>
          <Card className="p-5">
            <p className="mb-3 text-[13px] font-semibold text-ink">Evidence</p>
            {rec.attachments.length === 0 ? (
              <p className="text-xs text-subtle">Nothing was attached.</p>
            ) : (
              <ul className="grid gap-2">
                {rec.attachments.map((a) => (
                  <li key={a.id}>
                    <a href={`/production-files/${r.id}/${a.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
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
              <Field label="Note (required to reject)">
                <textarea name="note" rows={3} className={textareaClass} />
              </Field>
              {sp.error === "note" && <p className="text-[11px] text-danger">Add a short reason so {rec.first} knows what to fix.</p>}
              <div className="flex gap-2">
                <button formAction={decideRecord.bind(null, r.id, "approved")} className={buttonClass.primary}>
                  Approve
                </button>
                <button formAction={decideRecord.bind(null, r.id, "rejected")} className={buttonClass.danger}>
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
