import { Archive, CircleAlert, CircleCheck, Clock, Download, FileText, Lock, Plus } from "lucide-react";
import Link from "next/link";
import { ActionForm, Badge, buttonClass, DefinitionList, Drawer, EmptyState, Field, fieldClass, Notice, Table, Td, Th, THead, Tr } from "@/components/ui";
import { daysUntil, type personDocuments, type loadDocument } from "@/lib/documents";
import { actionBadges, EXPIRY, fmtSize, VERIFY } from "@/lib/documents/labels";
import { fmtDateTime, fmtLongDate } from "@/lib/format";
import { AddDocumentForm } from "./add-document-form";
import { archiveDocument, uploadVersion, verifyDocument } from "./document-actions";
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
  detail,
  adding,
  isAdmin,
  today,
  notice,
  rejecting,
  rejectError,
}: {
  employeeId: string;
  data: Data;
  detail: Detail | null;
  adding: boolean;
  isAdmin: boolean;
  today: string;
  notice?: string;
  rejecting: boolean;
  rejectError: boolean;
}) {
  const base = `/people/${employeeId}/documents`;
  return (
    <>
      {notice && <Notice>{notice}</Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <SummaryCard icon={<FileText className="size-4" />} label="Total documents" value={data.counts.total} tone="bg-pale text-primary" />
        <SummaryCard icon={<Clock className="size-4" />} label="Expiring soon (30 days)" value={data.counts.expiring} tone="bg-warning-soft text-warning" />
        <SummaryCard icon={<CircleAlert className="size-4" />} label="Expired" value={data.counts.expired} tone="bg-danger-soft text-danger" />
      </div>

      <Section
        title="Documents"
        aside={
          <Link href={`${base}?doc=new`} scroll={false} className={`${buttonClass.primary} h-8 text-xs`}>
            <Plus className="size-4" /> Add document
          </Link>
        }
      >
        {data.items.length === 0 ? (
          <EmptyState icon={<FileText className="size-5" />} title="No documents yet" detail="Add contracts, licences, visas, certificates and checks. Expiry dates trigger reminders." />
        ) : (
          <div className="-m-5">
            <Table>
              <THead>
                <Th>Document</Th>
                <Th>Category</Th>
                <Th>Number</Th>
                <Th>Expiry</Th>
                <Th>Status</Th>
                <Th>
                  <span className="sr-only">Open</span>
                </Th>
              </THead>
              <tbody>
                {data.items.map((d) => {
                  const v = VERIFY[d.verification];
                  return (
                    <Tr key={d.id}>
                      <Td>
                        <span className="flex items-center gap-1.5 font-medium">
                          {d.confidential && <Lock className="size-3.5 text-subtle" aria-label="Confidential" />}
                          {d.name}
                        </span>
                        <span className="block text-[11px] text-subtle">
                          {d.docType ?? "—"} · v{d.versions[0]?.version ?? 1}
                        </span>
                      </Td>
                      <Td>{d.category}</Td>
                      <Td>{d.number ?? "—"}</Td>
                      <Td>
                        {d.expiryDate ? day(d.expiryDate) : "—"}
                        <span className="block">
                          <Badge tone={EXPIRY[d.status][1]}>{EXPIRY[d.status][0]}</Badge>
                        </span>
                      </Td>
                      <Td>
                        <span className="flex flex-wrap gap-1">
                          {v && <Badge tone={v[1]}>{v[0]}</Badge>}
                          {actionBadges(d).map(([l, t]) => (
                            <Badge key={l} tone={t}>
                              {l}
                            </Badge>
                          ))}
                          {!v && !d.needsSignature && !d.needsAck && <span className="text-subtle">—</span>}
                        </span>
                      </Td>
                      <Td className="text-right">
                        <Link href={`${base}?doc=${d.id}`} scroll={false} className={buttonClass.row}>
                          Open
                        </Link>
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
        )}
        {data.hiddenConfidential > 0 && (
          <p className="mt-4 flex items-center gap-1.5 text-[11px] text-subtle">
            <Lock className="size-3.5" /> {data.hiddenConfidential} confidential document{data.hiddenConfidential === 1 ? " is" : "s are"} visible to admins only.
          </p>
        )}
      </Section>

      <Section title="Forms" className="mt-4">
        <p className="text-xs text-subtle">Assigned forms (inductions, inspections, checklists) appear here once the Forms module is added.</p>
      </Section>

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
