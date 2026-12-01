import { ChevronLeft, ChevronRight, Search, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, cn, EmptyState, fieldClass, PageHeader, PersonCell, Table, TableFooter, Td, Th, THead, Tr, type Tone } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { listPeople } from "@/lib/people";
import { EMPLOYMENT_STATUSES, isPersonType, PERSON_TYPES } from "@/lib/people/rules";

export const metadata = { title: "People" };

const typeTone: Record<string, Tone> = { employee: "info", contractor: "ai", labour_hire: "warning", intern: "warning", student: "success", volunteer: "neutral", visitor: "neutral" };
const statusTone: Record<string, Tone> = { active: "success", pending_start: "info", on_leave: "warning", suspended: "danger", terminated: "neutral", inactive: "neutral" };

/** People list (lead spec, PDF p.9): everyone the workspace manages, not only employees. */
export default async function PeoplePage({ searchParams }: PageProps<"/people">) {
  const { active } = await requireRole("manager");
  const sp = await searchParams;
  const s = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string).trim() : "");
  const filters = {
    q: s("q"),
    type: isPersonType(s("type")) ? s("type") : "",
    site: /^[0-9a-f-]{36}$/.test(s("site")) ? s("site") : "",
    status: s("status") in EMPLOYMENT_STATUSES ? s("status") : "",
    page: Number(s("page")) || 1,
  };
  const r = await withTenant(active.tenantId, (tx) => listPeople(tx, filters));
  const href = (page: number) =>
    `/people?${new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([k, v]) => v && k !== "page")), page: String(page) } as Record<string, string>)}`;
  const select = cn(fieldClass, "h-9 w-auto text-xs");

  return (
    <>
      <PageHeader title="People" meta="Manage your workforce, including employees, contractors, labour hire, interns and visitors." />
      <Link href="/people/new" className="mb-5 flex max-w-sm items-center gap-4 rounded-card border border-primary/30 bg-pale/60 p-4 hover:border-primary">
        <span className="flex size-11 items-center justify-center rounded-lg bg-primary text-white">
          <UserPlus className="size-5" />
        </span>
        <span className="flex-1">
          <span className="block text-[15px] font-semibold text-navy">Add Person</span>
          <span className="block text-xs text-subtle">Create a profile and choose the person type.</span>
        </span>
        <ChevronRight className="size-5 text-navy" />
      </Link>

      <form className="mb-4 flex flex-wrap items-center gap-2">
        <span className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-subtle" />
          <input name="q" defaultValue={filters.q} placeholder="Search by name, ID or email…" className={cn(fieldClass, "h-9 w-64 pl-8 text-xs")} />
        </span>
        <select name="type" defaultValue={filters.type} aria-label="Person type" className={select}>
          <option value="">Person type: All</option>
          {Object.entries(PERSON_TYPES).map(([k, t]) => (
            <option key={k} value={k}>
              {t.label}
            </option>
          ))}
        </select>
        <select name="site" defaultValue={filters.site} aria-label="Site" className={select}>
          <option value="">All sites</option>
          {r.sites.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select name="status" defaultValue={filters.status} aria-label="Status" className={select}>
          <option value="">All status</option>
          {Object.entries(EMPLOYMENT_STATUSES).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <button className={cn(buttonClass.secondary, "h-9 text-xs")}>Apply</button>
        {(filters.q || filters.type || filters.site || filters.status) && (
          <Link href="/people" className={buttonClass.link}>
            Clear
          </Link>
        )}
      </form>

      <Card className="overflow-hidden">
        {r.rows.length === 0 ? (
          <EmptyState icon={<Users className="size-5" />} title="No people found" detail="Try another search or filter, or add a person." />
        ) : (
          <>
            <Table>
              <THead>
                <Th>Name</Th>
                <Th>Person type</Th>
                <Th>Site / location</Th>
                <Th>Position</Th>
                <Th>Status</Th>
                <Th className="text-right">Actions</Th>
              </THead>
              <tbody>
                {r.rows.map(({ e, site }) => (
                  <Tr key={e.id}>
                    <Td>
                      <Link href={`/people/${e.id}/personal`} className="hover:text-primary">
                        <PersonCell name={`${e.firstName} ${e.lastName}`} sub={e.code} src={e.photoUrl} size={32} />
                      </Link>
                    </Td>
                    <Td>
                      <Badge tone={typeTone[e.personType]}>{PERSON_TYPES[e.personType].label}</Badge>
                    </Td>
                    <Td>{site ?? "—"}</Td>
                    <Td className="text-subtle">{e.jobTitle ?? "—"}</Td>
                    <Td>
                      <Badge tone={statusTone[e.employmentStatus]}>{EMPLOYMENT_STATUSES[e.employmentStatus]}</Badge>
                    </Td>
                    <Td className="text-right">
                      <Link href={`/people/${e.id}/personal`} className={buttonClass.row}>
                        Open
                      </Link>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <TableFooter
              aside={
                <span className="flex items-center gap-1">
                  {r.page > 1 ? (
                    <Link href={href(r.page - 1)} aria-label="Previous page" className="rounded p-1 hover:bg-canvas">
                      <ChevronLeft className="size-4" />
                    </Link>
                  ) : null}
                  <span>
                    Page {r.page} of {r.pages}
                  </span>
                  {r.page < r.pages ? (
                    <Link href={href(r.page + 1)} aria-label="Next page" className="rounded p-1 hover:bg-canvas">
                      <ChevronRight className="size-4" />
                    </Link>
                  ) : null}
                </span>
              }
            >
              Showing {(r.page - 1) * 20 + 1}–{Math.min(r.page * 20, r.total)} of {r.total}
            </TableFooter>
          </>
        )}
      </Card>
    </>
  );
}
