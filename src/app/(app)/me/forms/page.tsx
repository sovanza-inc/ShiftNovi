import { and, eq } from "drizzle-orm";
import { ChevronRight, ClipboardList, Plus } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, CardHeader, EmptyState, Notice, NotLinked, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { formTemplates } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { requireModule } from "@/lib/modules";
import { ymdIn } from "@/lib/dates";
import { type FormRequestRow, listRequests, STATUS_LABEL, summarise, syncRequests } from "@/lib/forms";
import { statusTone } from "@/lib/forms/labels";
import { fmtLongDate } from "@/lib/format";
import { myEmployee } from "@/lib/people/employee";
import { startOnDemand } from "./actions";

export const metadata = { title: "My forms" };

const day = (ymd: string) => fmtLongDate(new Date(`${ymd}T12:00:00Z`));

/** My forms list rows: name, category, due date and status. */
function RequestList({ items }: { items: FormRequestRow[] }) {
  return (
    <ul>
      {items.map((r) => (
        <li key={r.id} className="border-t border-line-soft first:border-0">
          <Link href={`/me/forms/${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas">
            <ClipboardList className="size-5 shrink-0 text-primary" strokeWidth={1.5} />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-ink">{r.name}</span>
              <span className="text-[11px] text-subtle">
                {r.category}
                {r.dueDate ? ` · Due ${day(r.dueDate)}` : ""}
              </span>
            </span>
            <Badge tone={statusTone(r.status)}>{STATUS_LABEL[r.status]}</Badge>
            <ChevronRight className="size-4 text-subtle" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** §18 (staff view): forms assigned to me, their status, and reports I can start any time. */
export default async function MyFormsPage({ searchParams }: PageProps<"/me/forms">) {
  const { user, active } = await requireRole("employee");
  await requireModule(active.tenantId, "forms");
  const sp = await searchParams;
  const today = ymdIn(new Date());
  const data = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return null;
    await syncRequests(tx, active.tenantId, today);
    const rows = (await listRequests(tx, today, { employeeId: me.e.id })).filter((r) => r.status !== "cancelled");
    const onDemand = await tx
      .select({ id: formTemplates.id, name: formTemplates.name, description: formTemplates.description })
      .from(formTemplates)
      .where(and(eq(formTemplates.onDemand, true), eq(formTemplates.status, "active")));
    return { rows, onDemand };
  });
  if (!data) return <NotLinked />;
  const { rows, onDemand } = data;
  const s = summarise(rows);
  const todo = rows.filter((r) => r.bucket === "pending");
  const done = rows.filter((r) => r.bucket !== "pending");

  return (
    <>
      <PageHeader title="My forms" meta={s.pending ? `${s.pending} to complete${s.overdue ? `, ${s.overdue} overdue` : ""}` : "You're all caught up"} />
      {sp.submitted === "1" && <Notice>Form submitted.</Notice>}
      <div className="grid gap-5">
        <Card className="overflow-hidden">
          <CardHeader title="To complete" />
          {todo.length ? <RequestList items={todo} /> : <EmptyState icon={<ClipboardList className="size-5" />} title="Nothing to complete" detail="Forms your manager assigns to you appear here." />}
        </Card>
        {onDemand.length > 0 && (
          <Card className="p-4">
            <p className="text-[13px] font-semibold text-ink">Report something</p>
            <p className="mb-3 text-xs text-subtle">Start these any time, for example after an incident or when you spot a hazard.</p>
            <div className="flex flex-wrap gap-2">
              {onDemand.map((t) => (
                <form key={t.id} action={startOnDemand.bind(null, t.id)}>
                  <button className={buttonClass.secondary}>
                    <Plus className="size-4" /> {t.name}
                  </button>
                </form>
              ))}
            </div>
          </Card>
        )}
        {done.length > 0 && (
          <Card className="overflow-hidden">
            <CardHeader title="Submitted" />
            <RequestList items={done} />
          </Card>
        )}
      </div>
    </>
  );
}
