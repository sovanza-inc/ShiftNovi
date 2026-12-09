import { ClipboardCheck, Plus } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, EmptyState, Kpi, Notice, PageHeader, PillTabs, Table, Td, Th, THead, Tr } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { fmtDay } from "@/lib/format";
import { requireModule } from "@/lib/modules";
import { checklistProgress, DUE_LABEL, dueState, isTaskStatus, listTasks, TASK_STATUS, type TaskStatus, taskTotals } from "@/lib/tasks";

export const metadata = { title: "Tasks" };

/** The Tasks module (managers and admins): every task, filterable by status. */
export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "tasks");
  const sp = await searchParams;
  const status = typeof sp.status === "string" && isTaskStatus(sp.status) ? (sp.status as TaskStatus) : undefined;
  const today = ymdIn(new Date());
  const all = await withTenant(active.tenantId, (tx) => listTasks(tx));
  const rows = status ? all.filter((t) => t.status === status) : all;
  const t = taskTotals(all, today);
  const FILTERS: [string, string][] = [
    ["", "All"],
    ["submitted", "Awaiting review"],
    ["assigned", "To do"],
    ["in_progress", "In progress"],
    ["returned", "Sent back"],
    ["approved", "Completed"],
    ["cancelled", "Cancelled"],
  ];

  return (
    <>
      <PageHeader
        title="Tasks"
        meta="Give work to people or teams and review what they hand in."
        actions={
          <Link href="/tasks/new" className={buttonClass.primary}>
            <Plus className="size-4" aria-hidden /> New task
          </Link>
        }
      />
      {typeof sp.created === "string" && (
        <Notice>
          Task created for {sp.created} {sp.created === "1" ? "person" : "people"}.
        </Notice>
      )}
      <div className="mb-4 grid gap-4 sm:grid-cols-4">
        <Kpi label="Open" value={t.open} />
        <Kpi label="Overdue" value={t.overdue} />
        <Kpi label="Awaiting review" value={t.review} />
        <Kpi label="Completed" value={t.done} />
      </div>
      <PillTabs label="Filter tasks" items={FILTERS.map(([k, l]) => ({ href: k ? `/tasks?status=${k}` : "/tasks", label: l, active: (status ?? "") === k }))} />
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={<ClipboardCheck className="size-5" />} title="No tasks here" detail="Create a task and give it to a person or a team." />
        ) : (
          <Table>
            <THead>
              <Th>Task</Th>
              <Th>Person</Th>
              <Th>Due</Th>
              <Th>Checklist</Th>
              <Th>Photos</Th>
              <Th>Status</Th>
              <Th>
                <span className="sr-only">Open</span>
              </Th>
            </THead>
            <tbody>
              {rows.map((r) => {
                const p = checklistProgress(r.checklist);
                const due = dueState(r.dueDate, r.status, today);
                return (
                  <Tr key={r.id}>
                    <Td className="max-w-64 truncate font-medium">{r.title}</Td>
                    <Td>{r.person}</Td>
                    <Td>
                      {r.dueDate ? fmtDay(r.dueDate) : "—"} {DUE_LABEL[due] && <Badge tone={due === "overdue" ? "danger" : "warning"}>{DUE_LABEL[due]}</Badge>}
                    </Td>
                    <Td>{p.total ? `${p.done} of ${p.total}` : "—"}</Td>
                    <Td>{r.photos || "—"}</Td>
                    <Td>
                      <Badge tone={TASK_STATUS[r.status].tone}>{TASK_STATUS[r.status].label}</Badge>
                    </Td>
                    <Td>
                      <Link href={`/tasks/${r.id}`} className={buttonClass.row}>
                        {r.status === "submitted" ? "Review" : "View"}
                      </Link>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
