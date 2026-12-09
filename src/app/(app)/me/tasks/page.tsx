import { ClipboardCheck } from "lucide-react";
import Link from "next/link";
import { Badge, Card, CardHeader, EmptyState, NotLinked, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { fmtDay } from "@/lib/format";
import { requireModule } from "@/lib/modules";
import { myEmployee } from "@/lib/people/employee";
import { checklistProgress, DUE_LABEL, dueState, isOpenForWork, listTasks, TASK_STATUS, type TaskRow } from "@/lib/tasks";

export const metadata = { title: "My tasks" };

function TaskItem({ t, today }: { t: TaskRow; today: string }) {
  const p = checklistProgress(t.checklist);
  const due = dueState(t.dueDate, t.status, today);
  return (
    <li className="border-b border-line-soft last:border-0">
      <Link href={`/me/tasks/${t.id}`} className="flex flex-wrap items-start gap-3 px-4 py-3 text-[13px] hover:bg-pale/50">
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-ink">{t.title}</span>
          <span className="text-xs text-subtle">
            {t.dueDate ? `Due ${fmtDay(t.dueDate)}` : "No due date"}
            {p.total > 0 && ` · ${p.done} of ${p.total} done`}
          </span>
          {t.status === "returned" && t.decisionNote && <span className="mt-1 block text-xs text-danger">Sent back: {t.decisionNote}</span>}
        </span>
        {DUE_LABEL[due] && <Badge tone={due === "overdue" ? "danger" : "warning"}>{DUE_LABEL[due]}</Badge>}
        <Badge tone={TASK_STATUS[t.status].tone}>{TASK_STATUS[t.status].label}</Badge>
      </Link>
    </li>
  );
}

/** Staff view of Tasks (spec §7.10): tasks assigned to me, with a history of finished ones. */
export default async function MyTasksPage() {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "tasks");
  const today = ymdIn(new Date());
  const all = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    return me ? listTasks(tx, { employeeId: me.e.id }) : null;
  });
  if (!all) return <NotLinked />;
  const open = all.filter((t) => isOpenForWork(t.status));
  const waiting = all.filter((t) => t.status === "submitted");
  const history = all.filter((t) => t.status === "approved" || t.status === "cancelled");
  const overdue = open.filter((t) => dueState(t.dueDate, t.status, today) === "overdue").length;

  return (
    <>
      <PageHeader title="My tasks" meta={open.length ? `${open.length} to do${overdue ? `, ${overdue} overdue` : ""}` : "Nothing to do right now"} />
      <div className="grid max-w-4xl gap-5">
        <Card className="overflow-hidden">
          <CardHeader title="To do" />
          {open.length === 0 ? (
            <EmptyState icon={<ClipboardCheck className="size-5" />} title="No tasks assigned" detail="When your manager gives you a task it will appear here." />
          ) : (
            <ul className="border-t border-line-soft">
              {open.map((t) => (
                <TaskItem key={t.id} t={t} today={today} />
              ))}
            </ul>
          )}
        </Card>
        {waiting.length > 0 && (
          <Card className="overflow-hidden">
            <CardHeader title="Waiting for review" />
            <ul className="border-t border-line-soft">
              {waiting.map((t) => (
                <TaskItem key={t.id} t={t} today={today} />
              ))}
            </ul>
          </Card>
        )}
        {history.length > 0 && (
          <Card className="overflow-hidden">
            <CardHeader title="History" />
            <ul className="border-t border-line-soft">
              {history.map((t) => (
                <TaskItem key={t.id} t={t} today={today} />
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
