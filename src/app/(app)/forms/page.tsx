import { asc, desc, eq } from "drizzle-orm";
import { ClipboardList, Plus, X } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, EmptyState, Kpi, Notice, PageHeader, PillTabs, Table, TableFooter, Td, Th, THead, Tr } from "@/components/ui";
import { withTenant } from "@/db";
import { employees, formAssignments, formTemplates, sites, teams } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { requireModule } from "@/lib/modules";
import { ymdIn } from "@/lib/dates";
import { isTrigger, listRequests, listTemplates, STATUS_LABEL, summarise, syncRequests, TRIGGERS } from "@/lib/forms";
import { statusTone } from "@/lib/forms/labels";
import { fmtLongDate } from "@/lib/format";
import { EMPLOYMENT_TYPES } from "@/lib/people/rules";
import { endAssignment } from "./actions";

export const metadata = { title: "Forms" };

const day = (ymd: string | null) => (ymd ? fmtLongDate(new Date(`${ymd}T12:00:00Z`)) : "—");
const RECUR = { once: "Once", daily: "Daily", weekly: "Weekly", monthly: "Monthly" } as const;
const FILTERS = { all: "All", pending: "Pending", overdue: "Overdue", review: "Needs review", completed: "Completed" } as const;

/** Main Forms module (Admin, §16–17): submissions to review, templates, and assignments. ?person= filters to one person. */
export default async function FormsPage({ searchParams }: PageProps<"/forms">) {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "forms");
  const sp = await searchParams;
  const view = sp.view === "templates" || sp.view === "assignments" ? sp.view : "submissions";
  const person = typeof sp.person === "string" && /^[0-9a-f-]{36}$/.test(sp.person) ? sp.person : undefined;
  const filter = (typeof sp.status === "string" && sp.status in FILTERS ? sp.status : "all") as keyof typeof FILTERS;
  const today = ymdIn(new Date());

  const data = await withTenant(active.tenantId, async (tx) => {
    await syncRequests(tx, active.tenantId, today);
    const requests = await listRequests(tx, today, { employeeId: person });
    const templates = await listTemplates(tx, ["draft", "active", "archived"]);
    const assignments = await tx
      .select({ a: formAssignments, name: formTemplates.name })
      .from(formAssignments)
      .innerJoin(formTemplates, eq(formTemplates.id, formAssignments.templateId))
      .orderBy(desc(formAssignments.createdAt));
    const [who] = person ? await tx.select({ first: employees.firstName, last: employees.lastName }).from(employees).where(eq(employees.id, person)) : [];
    const siteRows = await tx.select({ id: sites.id, name: sites.name }).from(sites);
    const teamRows = await tx.select({ id: teams.id, name: teams.name }).from(teams);
    const people = await tx.select({ id: employees.id, first: employees.firstName, last: employees.lastName }).from(employees).orderBy(asc(employees.firstName));
    return { requests, templates, assignments, who, siteRows, teamRows, people };
  });
  const s = summarise(data.requests);
  const needsReview = data.requests.filter((r) => r.status === "under_review").length;
  const shown = data.requests.filter((r) =>
    filter === "pending"
      ? r.bucket === "pending"
      : filter === "overdue"
        ? r.status === "overdue"
        : filter === "review"
          ? r.status === "under_review"
          : filter === "completed"
            ? r.bucket === "completed"
            : r.status !== "cancelled",
  );
  const q = (extra: Record<string, string>) => `/forms?${new URLSearchParams({ ...(person ? { person } : {}), ...extra })}`;
  const targetText = (t: { kind: string; values: string[] }) => {
    const names = (ids: { id: string; name: string }[]) => t.values.map((v) => ids.find((x) => x.id === v)?.name ?? "—").join(", ");
    if (t.kind === "everyone") return "Everyone";
    if (t.kind === "people") return names(data.people.map((p) => ({ id: p.id, name: `${p.first} ${p.last}` })));
    if (t.kind === "site") return `Site: ${names(data.siteRows)}`;
    if (t.kind === "team") return `Team: ${names(data.teamRows)}`;
    if (t.kind === "employment_type") return `Employment: ${t.values.map((v) => EMPLOYMENT_TYPES[v as keyof typeof EMPLOYMENT_TYPES] ?? v).join(", ")}`;
    return `Role: ${t.values.join(", ")}`;
  };

  return (
    <>
      <PageHeader
        title="Forms"
        meta={data.who ? `Showing ${data.who.first} ${data.who.last}` : "Build forms, assign them, and review what comes back."}
        actions={
          <Link href="/forms/templates/new" className={buttonClass.primary}>
            <Plus className="size-4" /> New form
          </Link>
        }
      />
      {sp.ended === "1" && <Notice>Assignment ended. Unstarted forms were cancelled.</Notice>}
      {data.who && (
        <p className="mb-4">
          <Link href={`/forms?view=${view}`} className="inline-flex items-center gap-1.5 rounded-full bg-pale px-3 py-1 text-xs font-medium text-primary">
            {data.who.first} {data.who.last} <X className="size-3.5" aria-label="Clear person filter" />
          </Link>
        </p>
      )}
      <PillTabs
        label="Forms views"
        items={[
          { href: q({}), label: "Submissions", active: view === "submissions", count: needsReview || undefined },
          { href: q({ view: "templates" }), label: "Templates", active: view === "templates" },
          { href: q({ view: "assignments" }), label: "Assignments", active: view === "assignments" },
        ]}
      />

      {view === "submissions" && (
        <>
          <div className="mt-4 mb-4 grid gap-4 sm:grid-cols-4">
            <Kpi label="Assigned" value={s.assigned} />
            <Kpi label="Completed" value={s.completed} />
            <Kpi label="Pending" value={s.pending} foot={s.overdue ? `${s.overdue} overdue` : undefined} />
            <Kpi label="Needs review" value={needsReview} />
          </div>
          <PillTabs label="Filter submissions" items={Object.entries(FILTERS).map(([k, l]) => ({ href: q(k === "all" ? {} : { status: k }), label: l, active: filter === k }))} />
          <Card className="overflow-hidden">
            {shown.length === 0 ? (
              <EmptyState icon={<ClipboardList className="size-5" />} title="No forms here" detail="Assign a published form to see submissions." />
            ) : (
              <>
                <Table>
                  <THead>
                    <Th>Form</Th>
                    <Th>Person</Th>
                    <Th>Assigned</Th>
                    <Th>Due</Th>
                    <Th>Submitted</Th>
                    <Th>Status</Th>
                    <Th>
                      <span className="sr-only">Open</span>
                    </Th>
                  </THead>
                  <tbody>
                    {shown.map((r) => (
                      <Tr key={r.id}>
                        <Td>
                          <span className="block font-medium">{r.name}</span>
                          <span className="text-[11px] text-subtle">{r.category}</span>
                        </Td>
                        <Td>{r.person}</Td>
                        <Td>{day(r.occurrence)}</Td>
                        <Td>{day(r.dueDate)}</Td>
                        <Td>{r.submittedAt ? fmtLongDate(r.submittedAt) : "—"}</Td>
                        <Td>
                          <Badge tone={statusTone(r.status)}>{STATUS_LABEL[r.status]}</Badge>
                        </Td>
                        <Td className="text-right">
                          <Link href={`/forms/submissions/${r.id}`} className={buttonClass.row}>
                            {r.status === "under_review" ? "Review" : "View"}
                          </Link>
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
                <TableFooter>
                  Showing {shown.length} form{shown.length === 1 ? "" : "s"}
                </TableFooter>
              </>
            )}
          </Card>
        </>
      )}

      {view === "templates" && (
        <Card className="mt-4 overflow-hidden">
          {data.templates.length === 0 ? (
            <EmptyState icon={<ClipboardList className="size-5" />} title="No forms yet" detail="Create inductions, inspections, checklists and reports." />
          ) : (
            <Table>
              <THead>
                <Th>Form</Th>
                <Th>Category</Th>
                <Th>Questions</Th>
                <Th>Options</Th>
                <Th>Status</Th>
                <Th>
                  <span className="sr-only">Open</span>
                </Th>
              </THead>
              <tbody>
                {data.templates.map((t) => (
                  <Tr key={t.id}>
                    <Td className="font-medium">{t.name}</Td>
                    <Td>{t.category}</Td>
                    <Td>{t.fields.length}</Td>
                    <Td className="text-subtle">{[t.requiresApproval && (t.approvalLevels > 1 ? "Needs two approvals" : "Needs approval"), t.onDemand && "Anyone, any time"].filter(Boolean).join(" · ") || "—"}</Td>
                    <Td>
                      <Badge tone={t.status === "active" ? "success" : "neutral"}>{t.status === "active" ? `Published · v${t.version}` : t.status === "draft" ? "Draft" : "Archived"}</Badge>
                    </Td>
                    <Td className="text-right">
                      <Link href={`/forms/templates/${t.id}`} className={buttonClass.row}>
                        Open
                      </Link>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      {view === "assignments" && (
        <Card className="mt-4 overflow-hidden">
          {data.assignments.length === 0 ? (
            <EmptyState icon={<ClipboardList className="size-5" />} title="No assignments" detail="Open a published form and choose Assign." />
          ) : (
            <Table>
              <THead>
                <Th>Form</Th>
                <Th>Assigned to</Th>
                <Th>Repeats</Th>
                <Th>From</Th>
                <Th>Due</Th>
                <Th>Status</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </THead>
              <tbody>
                {data.assignments.map(({ a, name }) => (
                  <Tr key={a.id}>
                    <Td className="font-medium">{name}</Td>
                    <Td className="max-w-xs truncate whitespace-normal">{targetText(a.target)}</Td>
                    <Td>{a.trigger !== "none" && isTrigger(a.trigger) ? TRIGGERS[a.trigger].label : RECUR[a.recurrence]}</Td>
                    <Td>
                      {day(a.startDate)}
                      {a.endDate ? ` – ${day(a.endDate)}` : ""}
                    </Td>
                    <Td>{a.dueDays} days</Td>
                    <Td>
                      <Badge tone={a.active ? "success" : "neutral"}>{a.active ? "Active" : "Ended"}</Badge>
                    </Td>
                    <Td className="text-right">
                      {a.active && (
                        <form action={endAssignment.bind(null, a.id)}>
                          <button className={buttonClass.ghostDanger}>End</button>
                        </form>
                      )}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}
    </>
  );
}
