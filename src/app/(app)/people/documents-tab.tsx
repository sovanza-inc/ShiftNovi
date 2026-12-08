import { Archive, CircleAlert, CircleCheck, ClipboardList, Clock, Download, FileImage, FileText, FileType, Inbox, Lock, MoreHorizontal, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { ActionForm, Badge, buttonClass, DefinitionList, Drawer, EmptyState, Field, fieldClass, Notice } from "@/components/ui";
import { daysUntil, type PersonRequest, type personDocuments, type loadDocument } from "@/lib/documents";
import { fmtSize, primaryStatus, REQUEST_STATUS } from "@/lib/documents/labels";
import { fmtDateTime, fmtLongDate } from "@/lib/format";
import type { FormRequestRow } from "@/lib/forms";
import { AddDocumentForm } from "./add-document-form";
import { BulkUploadForm } from "./bulk-upload-form";
import { type FormsFilter, FormsSubTab } from "./forms-subtab";
import { archiveDocument, uploadVersion, verifyDocument } from "./document-actions";
import { cancelRequest, decideRequest, requestDocument } from "./document-request-actions";
import { Section } from "./profile-shell";

type Data = Awaited<ReturnType<typeof personDocuments>>;
type Detail = NonNullable<Awaited<ReturnType<typeof loadDocument>>>;

const day = (ymd: string) => fmtLongDate(new Date(`${ymd}T12:00:00Z`));

function SummaryCard({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number; tone: string }) {
  return (
    <div className="flex items-center gap-3 rounded-card border border-line bg-white px-4 py-3">
      <span className={`flex size-9 items-center justify-center rounded-md ${tone}`}>{icon}</span>
      <span>
        <span className="block text-[22px] leading-7 font-semibold text-ink">{value}</span>
        <span className="text-xs text-subtle">{label}</span>
      </span>
    </div>
  );
}

/** People → Documents (D7): summary cards, the list, and a drawer to add or open a document. */
export function DocumentsTab({
  employeeId,
  data,
  requests,
  requesting,
  detail,
  adding,
  bulk,
  isAdmin,
  today,
  notice,
  rejecting,
  rejectError,
  forms,
  view,
}: {
  employeeId: string;
  data: Data;
  requests: PersonRequest[];
  requesting: boolean;
  detail: Detail | null;
  adding: boolean;
  bulk: boolean;
  isAdmin: boolean;
  today: string;
  notice?: string;
  rejecting: boolean;
  rejectError: boolean;
  /** Present when the plan includes Forms: adds the Forms sub-tab (§13). */
  forms: { rows: FormRequestRow[]; filter: FormsFilter } | null;
  view: "documents" | "forms";
}) {
  const base = `/people/${employeeId}/documents`;
  const subTabs = forms && (
    <nav aria-label="Documents and forms" className="mb-4 flex gap-1 border-b border-line">
      {(["documents", "forms"] as const).map((v) => (
        <Link
          key={v}
          href={v === "documents" ? base : `${base}?view=forms`}
          scroll={false}
          aria-current={view === v ? "page" : undefined}
          className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-[13px] font-medium ${view === v ? "border-primary text-primary" : "border-transparent text-subtle hover:text-ink"}`}
        >
          {v === "documents" ? <FileText className="size-4" /> : <ClipboardList className="size-4" />}
          {v === "documents" ? "Documents" : "Forms"}
        </Link>
      ))}
    </nav>
  );
  if (forms && view === "forms") {
    return (
      <>
        {subTabs}
        <FormsSubTab employeeId={employeeId} rows={forms.rows} filter={forms.filter} />
      </>
    );
  }
  return (
    <>
      {subTabs}
      {notice && <Notice>{notice}</Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <SummaryCard icon={<FileText className="size-4" />} label="Total documents" value={data.counts.total} tone="bg-pale text-primary" />
        <SummaryCard icon={<Clock className="size-4" />} label="Expiring soon (30 days)" value={data.counts.expiring} tone="bg-warning-soft text-warning" />
        <SummaryCard icon={<CircleAlert className="size-4" />} label="Expired" value={data.counts.expired} tone="bg-danger-soft text-danger" />
      </div>

      {requests.length > 0 && (
        <Section title="Document requests">
          <ul className="-mx-5 -my-2">
            {requests.map((q) => (
              <li key={q.id} className="border-b border-line-soft px-5 py-3 last:border-0">
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-ink">{q.name}</span>
                    <span className="block truncate text-[11px] text-subtle">
                      {[q.category, q.dueDate ? `Due ${day(q.dueDate)}` : null, q.status === "rejected" && q.rejectReason ? `Rejected: ${q.rejectReason}` : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <Badge tone={REQUEST_STATUS[q.status][1]}>{REQUEST_STATUS[q.status][0]}</Badge>
                  {q.status === "uploaded" && q.documentId && (
                    <Link href={`${base}?doc=${q.documentId}`} scroll={false} className={buttonClass.link}>
                      Open
                    </Link>
                  )}
                  {q.status !== "uploaded" && (
                    <form action={cancelRequest.bind(null, q.id)}>
                      <button className={buttonClass.link}>Cancel</button>
                    </form>
                  )}
                </div>
                {q.status === "uploaded" && (
                  <div className="mt-2 flex flex-wrap items-start gap-2">
                    <form action={decideRequest.bind(null, q.id, "accepted")}>
                      <button className={buttonClass.primary}>
                        <CircleCheck className="size-4" /> Accept
                      </button>
                    </form>
                    <details className="min-w-0">
                      <summary className={`${buttonClass.secondary} cursor-pointer list-none`}>Reject</summary>
                      <form action={decideRequest.bind(null, q.id, "rejected")} className="mt-2 flex items-end gap-2">
                        <Field label="Reason for rejecting">
                          <input name="reason" required minLength={3} className={fieldClass} />
                        </Field>
                        <button className={buttonClass.danger}>Reject</button>
                      </form>
                    </details>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section
        title="Documents"
        aside={
          <span className="flex gap-2">
            <Link href={`${base}?doc=request`} scroll={false} className={`${buttonClass.secondary} h-8 text-xs`}>
              <Inbox className="size-4" /> Request document
            </Link>
            <Link href={`${base}?doc=bulk`} scroll={false} className={`${buttonClass.secondary} h-8 text-xs`}>
              <Upload className="size-4" /> Bulk upload
            </Link>
            <Link href={`${base}?doc=new`} scroll={false} className={`${buttonClass.primary} h-8 text-xs`}>
              <Plus className="size-4" /> Add document
            </Link>
          </span>
        }
      >
        {data.items.length === 0 ? (
          <EmptyState icon={<FileText className="size-5" />} title="No documents yet" detail="Add contracts, licences, visas, certificates and checks. Expiry dates trigger reminders." />
        ) : (
          <ul className="-mx-5 -my-2">
            {data.items.map((d) => {
              const [label, tone] = primaryStatus(d);
              const Icon = d.versions[0]?.mime.startsWith("image/") ? FileImage : d.versions[0]?.mime === "application/pdf" ? FileType : FileText;
              return (
                <li key={d.id} className="flex items-center gap-3 border-b border-line-soft px-5 py-3 last:border-0">
                  <Icon className={`size-6 shrink-0 ${d.versions[0]?.mime === "application/pdf" ? "text-danger" : "text-primary"}`} strokeWidth={1.5} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                      {d.confidential && <Lock className="size-3.5 text-subtle" aria-label="Confidential" />}
                      {d.name}
                    </span>
                    <span className="block truncate text-[11px] text-subtle">
                      {[d.category, d.docType, d.number, d.expiryDate ? `Expires ${day(d.expiryDate)}` : null, `v${d.versions[0]?.version ?? 1}`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <Badge tone={tone}>{label}</Badge>
                  <Link href={`${base}?doc=${d.id}`} scroll={false} aria-label={`Open ${d.name}`} className="rounded-md p-1.5 text-subtle hover:bg-canvas hover:text-ink">
                    <MoreHorizontal className="size-5" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {data.hiddenConfidential > 0 && (
          <p className="mt-4 flex items-center gap-1.5 text-[11px] text-subtle">
            <Lock className="size-3.5" /> {data.hiddenConfidential} confidential document{data.hiddenConfidential === 1 ? " is" : "s are"} visible to admins only.
          </p>
        )}
      </Section>

      {requesting && (
        <Drawer title="Request document" close={base} subtitle="The person is notified and uploads it from My documents.">
          <ActionForm action={requestDocument.bind(null, employeeId)} submit="Send request">
            <Field label="What do you need?">
              <input name="name" placeholder="e.g. Updated First Aid certificate" className={fieldClass} />
            </Field>
            <Field label="Category">
              <select name="categoryId" className={fieldClass} defaultValue={data.categories[0]?.id}>
                {data.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Due date (optional)">
              <input name="dueDate" type="date" className={fieldClass} />
            </Field>
            <Field label="Instructions (optional)">
              <textarea name="instructions" rows={3} className={fieldClass} />
            </Field>
          </ActionForm>
        </Drawer>
      )}
      {bulk && (
        <Drawer title="Bulk upload" close={base} subtitle="Add several documents at once. Each file becomes its own document.">
          <BulkUploadForm employeeId={employeeId} categories={data.categories} isAdmin={isAdmin} doneHref={`${base}?bulk=1`} />
        </Drawer>
      )}
      {adding && (
        <Drawer title="Add document" close={base}>
          <AddDocumentForm employeeId={employeeId} categories={data.categories} isAdmin={isAdmin} cancelHref={base} />
        </Drawer>
      )}
      {detail && <DocumentDrawer d={detail} base={base} today={today} rejecting={rejecting} rejectError={rejectError} categories={data.categories} />}
    </>
  );
}

function DocumentDrawer({ d, base, today, rejecting, rejectError, categories }: { d: Detail; base: string; today: string; rejecting: boolean; rejectError: boolean; categories: Data["categories"] }) {
  const left = d.expiryDate ? daysUntil(d.expiryDate, today) : null;
  return (
    <Drawer title={d.name} close={base} subtitle={categories.find((c) => c.id === d.categoryId)?.name}>
      <DefinitionList
        items={[
          ["Type", d.docType ?? "—"],
          ["Number", d.number ?? "—"],
          ["Issuer", d.issuer ?? "—"],
          ["Issued", d.issueDate ? day(d.issueDate) : "—"],
          ["Expires", d.expiryDate ? `${day(d.expiryDate)} (${left! < 0 ? `${-left!} days ago` : left === 0 ? "today" : `in ${left} days`})` : "No expiry"],
          ["Access", d.confidential ? "Confidential · admins only" : d.employeeVisible ? "Managers, admins and the person" : "Managers and admins"],
          [
            "Verification",
            d.verification === "not_required"
              ? "Not required"
              : d.verification === "pending"
                ? "Pending"
                : `${d.verification === "verified" ? "Verified" : "Rejected"}${d.verifiedByName ? ` by ${d.verifiedByName}` : ""}${d.verifiedAt ? `, ${fmtDateTime(d.verifiedAt)}` : ""}`,
          ],
          ...(d.rejectReason ? [["Reason", d.rejectReason] as [string, string]] : []),
          ...(d.needsSignature ? [["Signature", d.signedAt ? `Signed “${d.signedName}”, ${fmtDateTime(d.signedAt)}` : "Awaiting signature"] as [string, string]] : []),
          ...(d.needsAck ? [["Acknowledgement", d.acknowledgedAt ? `Acknowledged ${fmtDateTime(d.acknowledgedAt)}` : "Awaiting acknowledgement"] as [string, string]] : []),
        ]}
      />
      {d.notes && <p className="mt-3 rounded-md bg-canvas px-3 py-2 text-xs text-ink">{d.notes}</p>}

      {d.verification === "pending" && (
        <div className="mt-4 rounded-md border border-line p-3">
          <p className="text-xs font-semibold text-ink">Verify this document</p>
          {rejecting ? (
            <form action={verifyDocument.bind(null, d.id, "rejected")} className="mt-2 grid gap-2">
              <Field label="Reason for rejecting">
                <input name="reason" required minLength={3} autoFocus className={fieldClass} />
              </Field>
              {rejectError && <p className="text-[11px] text-danger">Give a reason so the person knows what to fix.</p>}
              <div className="flex gap-2">
                <Link href={`${base}?doc=${d.id}`} scroll={false} className={buttonClass.secondary}>
                  Cancel
                </Link>
                <button className={buttonClass.danger}>Reject</button>
              </div>
            </form>
          ) : (
            <div className="mt-2 flex gap-2">
              <form action={verifyDocument.bind(null, d.id, "verified")}>
                <button className={buttonClass.primary}>
                  <CircleCheck className="size-4" /> Mark verified
                </button>
              </form>
              <Link href={`${base}?doc=${d.id}&reject=1`} scroll={false} className={buttonClass.secondary}>
                Reject
              </Link>
            </div>
          )}
        </div>
      )}

      <h3 className="mt-5 text-xs font-semibold text-ink">Versions</h3>
      <ul className="mt-2 grid gap-1.5">
        {d.versions.map((v) => (
          <li key={v.id} className="flex items-center gap-2 rounded-md border border-line-soft px-3 py-2 text-xs">
            <span className="font-medium text-ink">v{v.version}</span>
            <span className="min-w-0 flex-1 truncate text-subtle" title={v.filename}>
              {v.filename} · {fmtSize(v.size)} · {fmtDateTime(v.createdAt)}
            </span>
            <a href={`/documents/${d.id}?v=${v.version}`} target="_blank" rel="noreferrer" className={buttonClass.link}>
              <Download className="size-3.5" /> Download
            </a>
          </li>
        ))}
      </ul>

      <div className="mt-5 rounded-md border border-line p-3">
        <ActionForm action={uploadVersion.bind(null, d.id)} submit="Upload new version">
          <Field label="New version" help="Signatures, acknowledgements and verification start again.">
            <input name="file" type="file" className="text-xs" />
          </Field>
          <Field label="New expiry date (optional)">
            <input name="expiryDate" type="date" className={fieldClass} />
          </Field>
        </ActionForm>
      </div>

      <form action={archiveDocument.bind(null, d.id)} className="mt-5">
        <button className={buttonClass.ghostDanger}>
          <Archive className="size-4" /> Archive document
        </button>
        <p className="mt-1 text-[11px] text-subtle">Archived documents leave the list but stay in the audit history.</p>
      </form>
    </Drawer>
  );
}
