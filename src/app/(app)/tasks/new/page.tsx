import { and, asc, eq } from "drizzle-orm";
import { BackLink, buttonClass, Card, Field, fieldClass, PageHeader, textareaClass } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { employees, teams } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { requireModule } from "@/lib/modules";
import { MAX_CHECKLIST } from "@/lib/tasks";
import { createTask } from "../actions";

export const metadata = { title: "New task" };

export default async function NewTaskPage({ searchParams }: PageProps<"/tasks/new">) {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "tasks");
  const sp = await searchParams;
  const today = ymdIn(new Date());
  const [people, groups] = await withTenant(active.tenantId, (tx) =>
    sequential([
      tx
        .select({ id: employees.id, first: employees.firstName, last: employees.lastName })
        .from(employees)
        .where(and(eq(employees.status, "active")))
        .orderBy(asc(employees.firstName), asc(employees.lastName)),
      tx.select({ id: teams.id, name: teams.name }).from(teams).orderBy(asc(teams.name)),
    ]),
  );

  return (
    <>
      <BackLink href="/tasks">Tasks</BackLink>
      <PageHeader title="New task" meta="Each person you choose gets their own copy to complete." />
      <Card className="max-w-2xl p-5">
        <form action={createTask} className="grid gap-4">
          {typeof sp.error === "string" && <p className="rounded-md border border-danger/30 bg-danger/5 px-3 py-2 text-[13px] text-danger">{sp.error}</p>}
          <Field label="Title">
            <input name="title" maxLength={120} placeholder="e.g. Deep clean the kitchen" className={fieldClass} />
          </Field>
          <Field label="Instructions (optional)">
            <textarea name="instructions" rows={4} maxLength={2000} className={textareaClass} />
          </Field>
          <Field label="Give it to">
            <select name="assignTo" defaultValue="" className={fieldClass}>
              <option value="" disabled>
                Choose…
              </option>
              {groups.length > 0 && (
                <optgroup label="Teams (everyone active in the team)">
                  {groups.map((g) => (
                    <option key={g.id} value={`t:${g.id}`}>
                      {g.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="People">
                {people.map((p) => (
                  <option key={p.id} value={`p:${p.id}`}>
                    {p.first} {p.last}
                  </option>
                ))}
              </optgroup>
            </select>
          </Field>
          <Field label="Due date (optional)">
            <input name="dueDate" type="date" min={today} className={`${fieldClass} max-w-48`} />
          </Field>
          <Field label={`Checklist (optional, one item per line, up to ${MAX_CHECKLIST})`}>
            <textarea name="checklist" rows={5} placeholder={"Mop floors\nEmpty bins\nWipe benches"} className={textareaClass} />
          </Field>
          <div>
            <button className={buttonClass.primary}>Create task</button>
          </div>
        </form>
      </Card>
    </>
  );
}
