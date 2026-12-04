import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { FormRenderer } from "@/components/forms/form-renderer";
import { BackLink, Badge, Card, Notice, NotLinked, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { formRequests, formTemplates } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { requireModule } from "@/lib/modules";
import { ymdIn } from "@/lib/dates";
import { canFill, formStatus, STATUS_LABEL } from "@/lib/forms";
import { statusTone } from "@/lib/forms/labels";
import { fmtDateTime, fmtLongDate } from "@/lib/format";
import { myEmployee } from "@/lib/people/employee";
import { FillForm } from "./fill-form";

export const metadata = { title: "Form" };

/** §18: complete, save as draft, submit, and correct a form sent back. Submitted forms are read-only. */
export default async function FillFormPage({ params }: PageProps<"/me/forms/[id]">) {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "forms");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const today = ymdIn(new Date());
  const data = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return null;
    const [row] = await tx
      .select({ r: formRequests, t: formTemplates })
      .from(formRequests)
      .innerJoin(formTemplates, eq(formTemplates.id, formRequests.templateId))
      .where(and(eq(formRequests.id, id), eq(formRequests.employeeId, me.e.id)));
    return { row: row ?? null };
  });
  if (!data) return <NotLinked />;
  if (!data.row) notFound();
  const { r, t } = data.row;
  const status = formStatus(r, today);
  const open = canFill(status);

  return (
    <>
      <BackLink href="/me/forms">My forms</BackLink>
      <PageHeader
        title={t.name}
        meta={
          <span className="flex flex-wrap items-center gap-2">
            {t.category}
            {r.dueDate && <> · Due {fmtLongDate(new Date(`${r.dueDate}T12:00:00Z`))}</>}
            <Badge tone={statusTone(status)}>{STATUS_LABEL[status]}</Badge>
          </span>
        }
      />
      {status === "correction_requested" && r.reviewNote && <Notice tone="warning">Changes requested: {r.reviewNote}</Notice>}
      {status === "rejected" && r.reviewNote && <Notice tone="danger">Rejected: {r.reviewNote}</Notice>}
      {r.submittedAt && !open && <Notice>Submitted {fmtDateTime(r.submittedAt)}.</Notice>}
      <Card className="max-w-3xl p-6">
        {t.description && <p className="mb-5 text-sm text-subtle">{t.description}</p>}
        {open ? (
          <FillForm requestId={r.id} fields={t.fields} answers={r.answers} />
        ) : (
          <FormRenderer readOnly fields={r.fieldsSnapshot ?? t.fields} answers={r.answers} fileBase={`/form-files/${r.id}`} />
        )}
      </Card>
    </>
  );
}
