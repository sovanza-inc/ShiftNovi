import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { FormRenderer } from "@/components/forms/form-renderer";
import { BackLink, Badge, buttonClass, Card, DefinitionList, Field, Notice, PageHeader, textareaClass } from "@/components/ui";
import { withTenant } from "@/db";
import { users } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { requireModule } from "@/lib/modules";
import { ymdIn } from "@/lib/dates";
import { formStatus, loadRequest, STATUS_LABEL } from "@/lib/forms";
import { decideReview } from "@/lib/forms/rules";
import { statusTone } from "@/lib/forms/labels";
import { fmtDateTime, fmtLongDate } from "@/lib/format";
import { reviewSubmission } from "../../actions";

export const metadata = { title: "Form submission" };

const day = (ymd: string | null) => (ymd ? fmtLongDate(new Date(`${ymd}T12:00:00Z`)) : "—");

/** One submission: answers as submitted (with the questions of that version), and the review (§16). */
export default async function SubmissionPage({ params, searchParams }: PageProps<"/forms/submissions/[id]">) {
  const { user, active } = await requireRole("manager");
  await requireModule(active.tenantId, "forms");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await withTenant(active.tenantId, async (tx) => {
    const row = await loadRequest(tx, id);
    if (!row) return null;
    const [reviewer] = row.r.reviewedBy ? await tx.select({ name: users.name }).from(users).where(eq(users.id, row.r.reviewedBy)) : [];
    return { ...row, reviewer: reviewer?.name ?? null };
  });
  if (!data) notFound();
  const { r, t } = data;
  const status = formStatus(r, ymdIn(new Date()));
  const reviewable = r.status === "submitted" && (r.review === "pending" || r.review === "not_required");
  // On the second step only an admin who didn't give the first approval can approve.
  const canApprove = !("error" in decideReview({ levels: t.approvalLevels, step: r.reviewStep, approvals: r.approvals, role: active.role, userId: user.id }, "approved"));
  const stepText = t.requiresApproval && t.approvalLevels > 1 && r.review === "pending" ? ` (approval ${r.reviewStep} of ${t.approvalLevels})` : "";

  return (
    <>
      <BackLink href={`/forms?person=${r.employeeId}`}>Forms</BackLink>
      <PageHeader
        title={t.name}
        meta={
          <span className="flex items-center gap-2">
            {data.first} {data.last} · {t.category} <Badge tone={statusTone(status)}>{STATUS_LABEL[status]}</Badge>
          </span>
        }
      />
      {sp.reviewed === "1" && <Notice>Review saved. {data.first} has been notified.</Notice>}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="p-6">
          {r.submittedAt || Object.keys(r.answers).length ? (
            <FormRenderer readOnly fields={r.fieldsSnapshot ?? t.fields} answers={r.answers} fileBase={`/form-files/${r.id}`} />
          ) : (
            <p className="text-sm text-subtle">Not started yet.</p>
          )}
        </Card>
        <div className="grid gap-4">
          <Card className="px-4 py-2">
            <DefinitionList
              items={[
                ["Assigned", day(r.occurrence)],
                ["Due", day(r.dueDate)],
                ["Submitted", r.submittedAt ? fmtDateTime(r.submittedAt) : "—"],
                ["Approval", t.requiresApproval ? (t.approvalLevels > 1 ? `Required: two approvals${stepText}` : "Required") : "Not required"],
                ...(r.reviewedAt ? [["Reviewed", `${data.reviewer ?? "—"}, ${fmtDateTime(r.reviewedAt)}`] as [string, string]] : []),
                ...(r.reviewNote ? [["Note", r.reviewNote] as [string, string]] : []),
              ]}
            />
          </Card>
          {reviewable && (
            <Card className="p-4">
              <p className="mb-2 text-[13px] font-semibold text-ink">Review</p>
              <form className="grid gap-3">
                <Field label="Note (required to reject or ask for changes)">
                  <textarea name="note" rows={3} className={textareaClass} />
                </Field>
                {sp.error === "note" && <p className="text-[11px] text-danger">Add a short note so {data.first} knows what to change.</p>}
                {typeof sp.error === "string" && sp.error !== "note" && <p className="text-[11px] text-danger">{sp.error}</p>}
                {t.requiresApproval && !canApprove && r.review === "pending" && <p className="text-[11px] text-subtle">This is waiting for a different workspace admin to give the second approval.</p>}
                <div className="flex flex-wrap gap-2">
                  {t.requiresApproval && canApprove && (
                    <button formAction={reviewSubmission.bind(null, r.id, "approved")} className={buttonClass.primary}>
                      Approve{stepText}
                    </button>
                  )}
                  <button formAction={reviewSubmission.bind(null, r.id, "correction_requested")} className={buttonClass.secondary}>
                    Ask for changes
                  </button>
                  {t.requiresApproval && (
                    <button formAction={reviewSubmission.bind(null, r.id, "rejected")} className={buttonClass.danger}>
                      Reject
                    </button>
                  )}
                </div>
              </form>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
