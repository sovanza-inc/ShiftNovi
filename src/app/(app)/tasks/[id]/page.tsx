import { Paperclip } from "lucide-react";
import { notFound } from "next/navigation";
import { BackLink, Badge, buttonClass, Card, DefinitionList, Field, Notice, PageHeader, textareaClass } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { fmtDateTime, fmtDay } from "@/lib/format";
import { requireModule } from "@/lib/modules";
import { checklistProgress, DUE_LABEL, dueState, isClosed, loadTask, TASK_STATUS } from "@/lib/tasks";
import { decideTask } from "../actions";

export const metadata = { title: "Task" };

export default async function TaskPage({ params, searchParams }: PageProps<"/tasks/[id]">) {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "tasks");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const d = await withTenant(active.tenantId, (tx) => loadTask(tx, id));
  if (!d) notFound();
  const t = d.t;
  const p = checklistProgress(t.checklist);
  const due = dueState(t.dueDate, t.status, ymdIn(new Date()));
  const decided = { approved: "Task completed.", returned: `Task sent back. ${d.first} has been notified.`, cancelled: "Task cancelled." }[String(sp.decided)];

  return (
    <>
      <BackLink href="/tasks">Tasks</BackLink>
      <PageHeader
        title={t.title}
        meta={
          <span className="flex items-center gap-2">
            {d.first} {d.last} <Badge tone={TASK_STATUS[t.status].tone}>{TASK_STATUS[t.status].label}</Badge>
            {DUE_LABEL[due] && <Badge tone={due === "overdue" ? "danger" : "warning"}>{DUE_LABEL[due]}</Badge>}
          </span>
        }
      />
      {decided && <Notice>{decided}</Notice>}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid gap-5">
          <Card className="px-5 py-2">
            <DefinitionList
              items={[
                ["Due", t.dueDate ? fmtDay(t.dueDate) : "No due date"],
                ["Set by", d.assigner ?? "—"],
                ["Created", fmtDateTime(t.createdAt)],
                ...(t.submittedAt ? ([["Submitted", fmtDateTime(t.submittedAt)]] as [string, string][]) : []),
                ...(t.completionNote ? ([["Their note", t.completionNote]] as [string, string][]) : []),
                ...(t.decidedAt ? ([[TASK_STATUS[t.status].label, `${d.decider ?? "—"}, ${fmtDateTime(t.decidedAt)}`]] as [string, string][]) : []),
                ...(t.decisionNote ? ([["Reason", t.decisionNote]] as [string, string][]) : []),
              ]}
            />
          </Card>
          {t.instructions && (
            <Card className="p-5">
              <p className="mb-2 text-[13px] font-semibold text-ink">Instructions</p>
              <p className="text-[13px] whitespace-pre-line text-ink">{t.instructions}</p>
            </Card>
          )}
          {p.total > 0 && (
            <Card className="p-5">
              <p className="mb-2 text-[13px] font-semibold text-ink">
                Checklist ({p.done} of {p.total})
              </p>
              <ul className="grid gap-1.5 text-[13px] text-ink">
                {t.checklist.map((c) => (
                  <li key={c.id} className="flex gap-2">
                    <span aria-hidden>{c.done ? "☑" : "☐"}</span>
                    <span className={c.done ? "" : "text-subtle"}>{c.text}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card className="p-5">
            <p className="mb-3 text-[13px] font-semibold text-ink">Photos and evidence</p>
            {d.attachments.length === 0 ? (
              <p className="text-xs text-subtle">Nothing attached.</p>
            ) : (
              <ul className="grid gap-2">
                {d.attachments.map((a) => (
                  <li key={a.id}>
                    <a href={`/task-files/${t.id}/${a.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
                      <Paperclip className="size-4" /> {a.name}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        {!isClosed(t.status) && (
          <Card className="p-4">
            <p className="mb-2 text-[13px] font-semibold text-ink">{t.status === "submitted" ? "Review" : "Manage"}</p>
            <form className="grid gap-3">
              <Field label={t.status === "submitted" ? "Reason (required to send back)" : "Reason (optional)"}>
                <textarea name="note" rows={3} className={textareaClass} />
              </Field>
              {sp.error === "note" && <p className="text-[11px] text-danger">Add a short reason so {d.first} knows what to fix.</p>}
              <div className="flex flex-wrap gap-2">
                {t.status === "submitted" && (
                  <>
                    <button formAction={decideTask.bind(null, t.id, "approved")} className={buttonClass.primary}>
                      Complete
                    </button>
                    <button formAction={decideTask.bind(null, t.id, "returned")} className={buttonClass.secondary}>
                      Send back
                    </button>
                  </>
                )}
                <button formAction={decideTask.bind(null, t.id, "cancelled")} className={buttonClass.danger}>
                  Cancel task
                </button>
              </div>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
