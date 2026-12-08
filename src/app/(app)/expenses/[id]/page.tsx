import { Paperclip } from "lucide-react";
import { notFound } from "next/navigation";
import { BackLink, Badge, buttonClass, Card, DefinitionList, Field, Notice, PageHeader, textareaClass } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { CLAIM_STATUS, dollars, loadClaim } from "@/lib/expenses";
import { fmtDateTime, fmtDay } from "@/lib/format";
import { requireModule } from "@/lib/modules";
import { decideClaim } from "../actions";

export const metadata = { title: "Expense claim" };

export default async function ClaimPage({ params, searchParams }: PageProps<"/expenses/[id]">) {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "expenses");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await withTenant(active.tenantId, (tx) => loadClaim(tx, id));
  if (!d) notFound();
  const c = d.c;
  const open = c.status === "submitted";

  return (
    <>
      <BackLink href="/expenses">Expenses</BackLink>
      <PageHeader
        title={`${dollars(c.amountCents)} · ${d.category}`}
        meta={
          <span className="flex items-center gap-2">
            {d.first} {d.last} <Badge tone={CLAIM_STATUS[c.status].tone}>{CLAIM_STATUS[c.status].label}</Badge>
          </span>
        }
      />
      {sp.decided === "approved" && <Notice>Claim approved. {d.first} has been notified.</Notice>}
      {sp.decided === "rejected" && <Notice>Claim rejected. {d.first} has been notified.</Notice>}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid gap-5">
          <Card className="px-5 py-2">
            <DefinitionList
              items={[
                ["For", c.description],
                ["Date spent", fmtDay(c.spentOn)],
                ["Shop or supplier", c.merchant || "—"],
                ["Submitted", fmtDateTime(c.createdAt)],
                ...(c.decidedAt ? ([[c.status === "approved" ? "Approved" : "Decided", `${d.decider ?? "—"}, ${fmtDateTime(c.decidedAt)}`]] as [string, string][]) : []),
                ...(c.decisionNote ? ([["Note", c.decisionNote]] as [string, string][]) : []),
              ]}
            />
          </Card>
          <Card className="p-5">
            <p className="mb-3 text-[13px] font-semibold text-ink">Receipts</p>
            {d.attachments.length === 0 ? (
              <p className="text-xs text-warning">No receipt was attached.</p>
            ) : (
              <ul className="grid gap-2">
                {d.attachments.map((a) => (
                  <li key={a.id}>
                    <a href={`/expense-files/${c.id}/${a.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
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
              {sp.error === "note" && <p className="text-[11px] text-danger">Add a short reason so {d.first} knows why.</p>}
              <div className="flex gap-2">
                <button formAction={decideClaim.bind(null, c.id, "approved")} className={buttonClass.primary}>
                  Approve
                </button>
                <button formAction={decideClaim.bind(null, c.id, "rejected")} className={buttonClass.danger}>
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
