import { CalendarDays, ChevronLeft, ChevronRight, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Avatar, Badge, buttonClass, Card, cn, DefinitionList, Drawer, EmptyState, Modal, Notice, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { fmtHm, fmtTime } from "@/lib/format";
import { assignmentIssues, blocking, type Issue, issueText, shiftIssues } from "@/lib/documents/compliance";
import { rosterWeek, shiftHours } from "@/lib/roster";
import { requireRole } from "@/lib/auth/session";
import { approveClaim, copyLastWeek, deleteShift, publishWeek } from "./actions";
import { ShiftForm } from "./shift-form";
import { addDays, mondayOf, ymdIn } from "@/lib/dates";

export const metadata = { title: "Roster" };

const dayHead = (ymd: string) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  return { wd: new Intl.DateTimeFormat("en-AU", { weekday: "short", timeZone: "UTC" }).format(d).toUpperCase(), n: d.getUTCDate() };
};
const rangeLabel = (a: string, b: string) => {
  const f = (y: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-AU", { ...o, timeZone: "UTC" }).format(new Date(`${y}T12:00:00Z`));
  return `${f(a, { day: "numeric" })}–${f(b, { day: "numeric", month: "long", year: "numeric" })}`;
};

/** Figma R1: weekly roster with budget, open shifts, drafts and coverage; R2 drawer; R3 publish dialog. */
export default async function RosterPage({ searchParams }: PageProps<"/roster">) {
  const { active } = await requireRole("manager");
  const sp = await searchParams;
  const today = ymdIn(new Date());
  const week = typeof sp.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? mondayOf(sp.week) : mondayOf(today);
  const filter = typeof sp.site === "string" && /^[0-9a-f-]{36}$/.test(sp.site) ? sp.site : "";
  const editing = typeof sp.shift === "string" ? sp.shift : null;
  const { r, issues, claimIssues } = await withTenant(active.tenantId, async (tx) => {
    const r = await rosterWeek(tx, week, filter || undefined);
    // Required documents: which rostered shifts have a missing or expired document, and the same for each open-shift claimant.
    const issues = await shiftIssues(tx, r.shifts);
    const claimIssues = new Map<string, Issue[]>();
    const open = typeof sp.shift === "string" ? r.shifts.find((s) => s.id === sp.shift && !s.employeeId) : null;
    if (open)
      for (const c of r.claims.filter((c) => c.shiftId === open.id))
        claimIssues.set(c.id, await assignmentIssues(tx, c.employeeId, { siteId: open.siteId, role: open.role, day: ymdIn(open.startsAt) }));
    return { r, issues, claimIssues };
  });
  const flagged = [...issues.values()];
  const blockedShifts = flagged.filter((i) => blocking(i).length).length;

  const q = (extra: Record<string, string> = {}) => `/roster?${new URLSearchParams({ week, ...(filter ? { site: filter } : {}), ...extra })}`;
  const siteName = new Map(r.sites.map((s) => [s.id, s.name]));
  const teamName = new Map(r.teams.map((t) => [t.id, t.name]));
  const byCell = (employeeId: string | null, day: string) => r.shifts.filter((s) => s.employeeId === employeeId && ymdIn(s.startsAt) === day);
  const people = r.staff.map((e) => ({ e, hours: r.shifts.filter((s) => s.employeeId === e.id).reduce((n, s) => n + shiftHours(s), 0) }));
  const editShift = editing && editing !== "new" ? r.shifts.find((s) => s.id === editing) : null;
  const newDay = typeof sp.day === "string" && r.days.includes(sp.day) ? sp.day : r.days[0];
  const newEmp = typeof sp.employee === "string" ? sp.employee : "";
  const empDefault = r.staff.find((e) => e.id === newEmp);

  return (
    <>
      <PageHeader
        title="Team roster"
        meta={`${rangeLabel(r.days[0], r.days[6])} · Plan the week with confidence.`}
        actions={
          <>
            <form action={copyLastWeek.bind(null, week, filter)}>
              <button className={buttonClass.secondary}>Copy last week</button>
            </form>
            <Link href={q({ publish: "1" })} scroll={false} className={cn(buttonClass.primary, !r.drafts && "pointer-events-none opacity-50")} aria-disabled={!r.drafts}>
              Publish changes
            </Link>
          </>
        }
      />

      {sp.published === "1" && <Notice>Roster published. Staff on these shifts can see them now.</Notice>}
      {sp.docwarn === "1" && (
        <Notice tone="warning" icon={<TriangleAlert className="size-4 shrink-0" />}>
          Shift saved, but this person is missing or has an expired document for this duty. Look for the warning on the shift.
        </Notice>
      )}
      {typeof sp.pubblocked === "string" && (
        <Notice tone="danger" icon={<TriangleAlert className="size-4 shrink-0" />}>
          Not published: {sp.pubblocked} shift{sp.pubblocked === "1" ? " has" : "s have"} a required document that is missing or expired. Fix or reassign the shifts marked with a warning, then publish
          again.
        </Notice>
      )}
      {sp.claimblocked === "1" && (
        <Notice tone="danger" icon={<TriangleAlert className="size-4 shrink-0" />}>
          That claim can&apos;t be approved: the person is missing a required document for this duty.
        </Notice>
      )}

      <Card className="mb-5 grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-5">
        {[
          [
            "Rostered hours",
            `${Math.round(r.rostered)} h`,
            r.weeklyBudget ? `of ${Math.round(r.weeklyBudget)} h budget` : "No budget set",
            r.weeklyBudget && r.rostered > r.weeklyBudget ? "text-warning" : "text-navy",
          ],
          ["People rostered", r.peopleRostered, `of ${r.staff.length} active`, "text-navy"],
          ["Open shifts", r.open.length, "need an employee", r.open.length ? "text-warning" : "text-navy"],
          ["Draft changes", r.drafts, r.drafts ? "ready to publish" : "all published", "text-navy"],
          [
            "Document issues",
            flagged.length,
            flagged.length ? `shift${flagged.length === 1 ? " needs" : "s need"} attention${blockedShifts ? ` (${blockedShifts} blocking)` : ""}` : "all clear",
            flagged.length ? (blockedShifts ? "text-danger" : "text-warning") : "text-navy",
          ],
        ].map(([label, value, foot, tone]) => (
          <div key={label as string}>
            <p className="text-[11px] text-subtle">{label}</p>
            <p className={cn("text-2xl leading-8 font-semibold", tone as string)}>
              {value} <span className="text-xs font-normal text-subtle">{foot}</span>
            </p>
          </div>
        ))}
      </Card>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <form className="flex">
          <input type="hidden" name="week" value={week} />
          <select name="site" defaultValue={filter} className="h-9 rounded-md border border-line bg-white px-3 text-xs text-ink" aria-label="Site">
            <option value="">All sites</option>
            {r.sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button className={cn(buttonClass.secondary, "ml-2 h-9 text-xs")}>Apply</button>
        </form>
        <span className="flex-1" />
        <Link href={q({ week: addDays(week, -7) })} aria-label="Previous week" className="rounded-md p-2 text-subtle hover:bg-white">
          <ChevronLeft className="size-4" />
        </Link>
        <Link href={`/roster${filter ? `?site=${filter}` : ""}`} className={cn(buttonClass.secondary, "h-9 text-xs")}>
          Today
        </Link>
        <Link href={q({ week: addDays(week, 7) })} aria-label="Next week" className="rounded-md p-2 text-subtle hover:bg-white">
          <ChevronRight className="size-4" />
        </Link>
        <Link href={q({ shift: "new" })} scroll={false} className={cn(buttonClass.primary, "h-9 text-xs")}>
          <Plus className="size-4" /> Add shift
        </Link>
      </div>

      <Card className="overflow-hidden">
        {r.staff.length === 0 ? (
          <EmptyState icon={<CalendarDays className="size-5" />} title="No one to roster" detail="Add employees to this site to start building the roster." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] table-fixed text-xs">
              <colgroup>
                <col className="w-52" />
                {r.days.map((d) => (
                  <col key={d} />
                ))}
              </colgroup>
              <thead>
                <tr className="border-b border-line-soft">
                  <th className="px-4 py-3 text-left text-[13px] font-medium text-ink">
                    Employees <span className="ml-1 text-[11px] font-normal text-subtle">{r.staff.length}</span>
                  </th>
                  {r.days.map((d, i) => {
                    const h = dayHead(d);
                    return (
                      <th key={d} className={cn("py-3 text-center font-medium", i >= 5 && "bg-canvas/60")}>
                        <span className="block text-[10px] tracking-wider text-faint">{h.wd}</span>
                        <span className={cn("mx-auto mt-1 flex size-7 items-center justify-center rounded-md text-sm", d === today ? "bg-navy text-white" : "text-ink")}>{h.n}</span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {people.map(({ e, hours }) => (
                  <tr key={e.id} className="border-b border-line-soft">
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2.5">
                        <Avatar name={`${e.firstName} ${e.lastName}`} src={e.photoUrl} size={32} />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium text-ink">
                            {e.firstName} {e.lastName}
                          </span>
                          <span className="block text-[11px] text-subtle">{e.jobTitle}</span>
                          <span className="block text-[10px] text-faint">{Math.round(hours)} h scheduled</span>
                        </span>
                      </span>
                    </td>
                    {r.days.map((d, i) => {
                      const cell = byCell(e.id, d);
                      const away = r.leave.filter((l) => l.employeeId === e.id && l.startDate <= d && l.endDate >= d);
                      return (
                        <td key={d} className={cn("p-1.5 align-top", i >= 5 && "bg-canvas/60")}>
                          {away.map((l) => (
                            <span
                              key={l.id}
                              className={cn(
                                "mb-1 block rounded-md px-2 py-1.5 text-[10px] leading-4 font-medium",
                                l.status === "approved" ? "bg-[repeating-linear-gradient(135deg,#fffaeb_0_6px,#fdf1d3_6px_12px)] text-warning" : "border border-dashed border-warning/50 text-warning",
                              )}
                            >
                              {l.type}
                              {l.partDay && ` · ${Number(l.hours)} h`}
                              {l.status === "pending" && " · pending"}
                            </span>
                          ))}
                          {cell.map((s) => (
                            <Link
                              key={s.id}
                              href={q({ shift: s.id })}
                              scroll={false}
                              className={cn(
                                "mb-1 block rounded-md border px-2 py-1.5 leading-4 hover:border-primary",
                                s.status === "draft" ? "border-primary bg-pale" : "border-line bg-white",
                                editing === s.id && "ring-2 ring-primary/30",
                              )}
                            >
                              <span className="flex items-center justify-between text-[12px] font-semibold text-navy">
                                <span>
                                  {fmtTime(s.startsAt)}–{fmtTime(s.endsAt)}
                                </span>
                                {issues.get(s.id) && (
                                  <span
                                    title={issueText(issues.get(s.id)!)}
                                    aria-label={`Document issue: ${issueText(issues.get(s.id)!)}`}
                                    className={blocking(issues.get(s.id)!).length ? "text-danger" : "text-warning"}
                                  >
                                    <TriangleAlert className="size-3.5" />
                                  </span>
                                )}
                              </span>
                              <span className="block truncate text-[10px] text-subtle">{filter ? (s.role ?? e.jobTitle) : siteName.get(s.siteId)}</span>
                              <span className="block text-[10px] text-faint">{s.status === "draft" ? <b className="font-medium text-primary">Draft change</b> : `${s.breakMinutes} min break`}</span>
                            </Link>
                          ))}
                          {cell.length === 0 && !away.some((l) => l.status === "approved" && !l.partDay) && (
                            <Link
                              href={q({ shift: "new", day: d, employee: e.id })}
                              scroll={false}
                              className="flex h-12 items-center justify-center rounded-md text-faint hover:bg-pale hover:text-primary"
                              aria-label={`Add shift for ${e.firstName} on ${d}`}
                            >
                              <Plus className="size-3.5 opacity-0 transition [tr:hover_&]:opacity-100" />
                            </Link>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="border-b border-line-soft">
                  <td className="px-4 py-3 text-[13px] font-medium text-ink">
                    Open shifts{" "}
                    <Badge tone={r.open.length ? "warning" : "neutral"} className="ml-1">
                      {r.open.length}
                    </Badge>
                  </td>
                  {r.days.map((d, i) => (
                    <td key={d} className={cn("p-1.5 align-top", i >= 5 && "bg-canvas/60")}>
                      {byCell(null, d).map((s) => (
                        <Link key={s.id} href={q({ shift: s.id })} scroll={false} className="mb-1 block rounded-md border border-warning/40 bg-warning-soft px-2 py-1.5 leading-4">
                          <span className="block text-[12px] font-semibold text-warning">
                            {fmtTime(s.startsAt)}–{fmtTime(s.endsAt)}
                          </span>
                          <span className="block truncate text-[10px] text-warning/80">{s.role ?? "Unassigned"} · Unassigned</span>
                          {r.claims.some((c) => c.shiftId === s.id) && (
                            <span className="mt-0.5 block text-[10px] font-semibold text-primary">
                              {r.claims.filter((c) => c.shiftId === s.id).length} claim{r.claims.filter((c) => c.shiftId === s.id).length === 1 ? "" : "s"} to review
                            </span>
                          )}
                        </Link>
                      ))}
                    </td>
                  ))}
                </tr>
                <tr className="bg-table-head">
                  <td className="px-4 py-2.5 text-[11px] text-subtle">Daily coverage</td>
                  {r.coverage.map((n, i) => (
                    <td key={r.days[i]} className={cn("py-2.5 text-center text-[11px] font-medium", n ? "text-warning" : "text-success")}>
                      {n ? `${n} open shift${n === 1 ? "" : "s"}` : "Covered"}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="mt-3 flex flex-wrap gap-5 text-[11px] text-subtle">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm border border-line bg-white" /> Published shift
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm border border-primary bg-pale" /> Draft change
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm border border-warning/40 bg-warning-soft" /> Open shift
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[repeating-linear-gradient(135deg,#fffaeb_0_2px,#fdf1d3_2px_4px)]" /> Approved leave
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm border border-dashed border-warning/60" /> Pending leave
        </span>
        <span className="flex-1" />
        All times Australia/Sydney
      </p>

      {editing && (editing === "new" || editShift) && (
        <Drawer title={editShift ? "Edit shift" : "Add shift"} close={q()}>
          {editShift && (
            <p className="mb-4 text-xs text-subtle">
              {editShift.status === "draft" ? <Badge tone="info">Draft</Badge> : <Badge tone="success">Published</Badge>}
              {editShift.teamId ? <span className="ml-2">{teamName.get(editShift.teamId)}</span> : null}
            </p>
          )}
          {editShift && issues.get(editShift.id) && (
            <div className={cn("mb-5 rounded-lg border p-4", blocking(issues.get(editShift.id)!).length ? "border-danger/30 bg-danger-soft" : "border-warning/40 bg-warning-soft")}>
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <TriangleAlert className="size-4" /> Required documents
              </p>
              <ul className="mt-1.5 grid gap-1 text-xs text-ink">
                {issues.get(editShift.id)!.map((i) => (
                  <li key={i.requirementId}>
                    {i.detail} <span className="text-subtle">· {i.mode === "block" ? "blocks publishing" : "warning only"}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {editShift && !editShift.employeeId && r.claims.some((c) => c.shiftId === editShift.id) && (
            <div className="mb-5 rounded-lg border border-primary/30 bg-pale/50 p-4">
              <p className="text-[13px] font-semibold text-ink">Claims from staff</p>
              <p className="mb-3 text-[11px] text-subtle">Approving assigns the shift and declines the other claims.</p>
              <ul className="grid gap-2">
                {r.claims
                  .filter((c) => c.shiftId === editShift.id)
                  .map((c) => (
                    <li key={c.id} className="flex items-center gap-2.5">
                      <Avatar name={`${c.firstName} ${c.lastName}`} src={c.photoUrl} size={26} />
                      <span className="flex-1 text-xs text-ink">
                        {c.firstName} {c.lastName}
                        {(claimIssues.get(c.id) ?? []).length > 0 && (
                          <span className={cn("block text-[11px]", blocking(claimIssues.get(c.id)!).length ? "text-danger" : "text-warning")}>
                            {issueText(claimIssues.get(c.id)!)}
                            {blocking(claimIssues.get(c.id)!).length > 0 && " · can't be approved"}
                          </span>
                        )}
                      </span>
                      <form action={approveClaim.bind(null, c.id, week, filter)}>
                        <button className={cn(buttonClass.primary, "h-8 text-xs")}>Approve</button>
                      </form>
                    </li>
                  ))}
              </ul>
            </div>
          )}
          <ShiftForm
            week={week}
            filter={filter}
            days={r.days.map((d) => {
              const h = dayHead(d);
              return { value: d, label: `${h.wd[0]}${h.wd.slice(1).toLowerCase()} ${h.n}` };
            })}
            sites={r.sites.map((s) => ({ id: s.id, name: s.name }))}
            staff={r.staff.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`, siteId: e.siteId }))}
            initial={
              editShift
                ? {
                    id: editShift.id,
                    day: ymdIn(editShift.startsAt),
                    siteId: editShift.siteId,
                    employeeId: editShift.employeeId ?? "",
                    start: fmtHm(editShift.startsAt),
                    end: fmtHm(editShift.endsAt),
                    breakMinutes: editShift.breakMinutes,
                    role: editShift.role ?? "",
                  }
                : {
                    day: newDay,
                    siteId: filter || empDefault?.siteId || r.sites[0]?.id || "",
                    employeeId: newEmp,
                    start: "08:00",
                    end: "16:30",
                    breakMinutes: 30,
                    role: empDefault?.jobTitle ?? "",
                  }
            }
          />
          {editShift && (
            <form action={deleteShift.bind(null, editShift.id, week, filter)} className="mt-3">
              <button className={cn(buttonClass.ghostDanger, "h-10 w-full")}>Delete shift</button>
            </form>
          )}
        </Drawer>
      )}

      {sp.publish === "1" && r.drafts > 0 && (
        <Modal
          title="Publish roster changes?"
          subtitle="Your team will see the updated roster after you publish."
          close={q()}
          action={publishWeek.bind(null, week, filter)}
          footer={
            <>
              <Link href={q()} scroll={false} className={buttonClass.secondary}>
                Cancel
              </Link>
              <button className={buttonClass.primary}>Publish changes</button>
            </>
          }
        >
          <DefinitionList
            className="mt-4 rounded-lg border border-line px-4"
            items={[
              ["Draft changes", r.drafts],
              ["Employees in this roster", r.peopleRostered],
              ["Open shifts", r.open.length ? `${r.open.length} remain unassigned` : "None"],
            ]}
          />
          <p className="mt-4 text-[13px] font-semibold">Notify staff</p>
          <div className="mt-2 flex gap-6 text-xs text-ink">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="push" defaultChecked className="size-4 accent-[#092d72]" /> Push notification
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="email" defaultChecked className="size-4 accent-[#092d72]" /> Email
            </label>
          </div>
          <p className="mt-2 text-[11px] text-subtle">{r.peopleRostered} employees will be notified.</p>
        </Modal>
      )}
    </>
  );
}
