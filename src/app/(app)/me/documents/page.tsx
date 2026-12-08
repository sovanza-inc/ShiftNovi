import { CircleCheck, Download, FileText } from "lucide-react";
import { ActionForm, Badge, buttonClass, Card, EmptyState, Field, fieldClass, NotLinked, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { personDocuments, personRequests } from "@/lib/documents";
import { fmtDateTime, fmtLongDate } from "@/lib/format";
import { myEmployee } from "@/lib/people/employee";
import { actionBadges, EXPIRY, REQUEST_STATUS } from "@/lib/documents/labels";
import { ACCEPT, MAX_DOCUMENT_MB } from "@/lib/documents/rules";
import { acknowledgeDocument, signDocument, uploadRequested } from "./actions";

export const metadata = { title: "My documents" };

/** D7 (staff view): documents shared with me; sign or acknowledge the ones that ask for it. */
export default async function MyDocumentsPage() {
  const { user, active } = await requireRole("employee");
  const today = ymdIn(new Date());
  const data = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return null;
    return { me, docs: await personDocuments(tx, active.tenantId, me.e.id, { role: "employee", employeeId: me.e.id }, today), requests: await personRequests(tx, me.e.id) };
  });
  if (!data) return <NotLinked />;
  const { me, docs, requests } = data;
  const asked = requests.filter((q) => q.status === "requested" || q.status === "rejected");
  const todo = docs.items.filter((d) => (d.needsSignature && !d.signedAt) || (d.needsAck && !d.acknowledgedAt));

  return (
    <>
      <PageHeader
        title="My documents"
        meta={todo.length + asked.length ? `${todo.length + asked.length} need${todo.length + asked.length === 1 ? "s" : ""} your attention` : "Contracts, licences and certificates shared with you"}
      />
      {requests.length > 0 && (
        <div className="mb-4 grid gap-4">
          {requests.map((q) => (
            <Card key={q.id} className="p-5">
              <div className="flex flex-wrap items-start gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{q.name}</span>
                  <span className="text-xs text-subtle">
                    Requested · {q.category}
                    {q.dueDate && ` · Due ${fmtLongDate(new Date(`${q.dueDate}T12:00:00Z`))}`}
                  </span>
                  {q.instructions && <span className="mt-1 block text-xs text-ink">{q.instructions}</span>}
                  {q.status === "rejected" && q.rejectReason && <span className="mt-1 block text-xs text-danger">Rejected: {q.rejectReason}</span>}
                </span>
                <Badge tone={REQUEST_STATUS[q.status][1]}>{REQUEST_STATUS[q.status][0]}</Badge>
              </div>
              {(q.status === "requested" || q.status === "rejected") && (
                <div className="mt-4 border-t border-line-soft pt-4">
                  <ActionForm action={uploadRequested.bind(null, q.id)} submit="Upload">
                    <Field label="File" help={`PDF, JPG, PNG, HEIC, DOCX or XLSX, up to ${MAX_DOCUMENT_MB} MB.`}>
                      <input name="file" type="file" accept={ACCEPT} className="text-xs" />
                    </Field>
                  </ActionForm>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      {docs.items.length === 0 && requests.length === 0 ? (
        <Card>
          <EmptyState icon={<FileText className="size-5" />} title="No documents shared with you" detail="Your manager will share contracts, policies and certificates here." />
        </Card>
      ) : (
        <div className="grid gap-4">
          {docs.items.map((d) => (
            <Card key={d.id} className="p-5">
              <div className="flex flex-wrap items-start gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{d.name}</span>
                  <span className="text-xs text-subtle">
                    {d.category}
                    {d.expiryDate && ` · Expires ${fmtLongDate(new Date(`${d.expiryDate}T12:00:00Z`))}`}
                  </span>
                  <span className="mt-1.5 flex flex-wrap gap-1">
                    {d.expiryDate && <Badge tone={EXPIRY[d.status][1]}>{EXPIRY[d.status][0]}</Badge>}
                    {actionBadges(d).map(([l, t]) => (
                      <Badge key={l} tone={t}>
                        {l}
                      </Badge>
                    ))}
                  </span>
                </span>
                <a href={`/documents/${d.id}`} target="_blank" rel="noreferrer" className={buttonClass.secondary}>
                  <Download className="size-4" /> View
                </a>
              </div>
              {d.needsAck && !d.acknowledgedAt && (
                <form action={acknowledgeDocument.bind(null, d.id)} className="mt-4 flex flex-wrap items-center gap-3 border-t border-line-soft pt-4">
                  <span className="flex-1 text-xs text-ink">Open the document, then confirm you&apos;ve read and understood it.</span>
                  <button className={buttonClass.primary}>
                    <CircleCheck className="size-4" /> I&apos;ve read this
                  </button>
                </form>
              )}
              {d.needsSignature && !d.signedAt && (
                <div className="mt-4 border-t border-line-soft pt-4">
                  <ActionForm action={signDocument.bind(null, d.id)} submit="Sign document">
                    <Field label="Type your full name to sign" help={`Signing as ${me.e.firstName} ${me.e.lastName}. Your name and the time are recorded.`}>
                      <input name="signature" autoComplete="name" className={`${fieldClass} max-w-sm font-serif text-base italic`} />
                    </Field>
                    <label className="flex items-start gap-2.5 text-xs text-ink">
                      <input type="checkbox" name="agree" className="mt-0.5 size-4 accent-[#092d72]" />I agree that typing my name is my electronic signature on this document.
                    </label>
                  </ActionForm>
                </div>
              )}
              {d.signedAt && (
                <p className="mt-3 text-[11px] text-subtle">
                  Signed “{d.signedName}” on {fmtDateTime(d.signedAt)}.
                </p>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
