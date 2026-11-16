import { ArrowLeft, ArrowRight, CircleCheck, Clock3, CreditCard, Fingerprint, KeyRound, Lock, PenLine, ScanFace, Smartphone, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar, Badge, buttonClass, Card, cn, Kpi } from "@/components/ui";
import { withTenant } from "@/db";
import { DEFAULT_TZ, fmtTime, punchTypeLabel, verifyLabel } from "@/lib/format";
import { addDays, ymdIn } from "@/lib/roster";
import { isWeekend } from "@/lib/leave-calc";
import { requireRole } from "@/lib/session";
import { type EmployeeTimesheet, employeeTimesheet } from "@/lib/timesheets";
import type { TsException } from "@/lib/timesheet-calc";
import { approveTimesheet, confirmEvidence, reopenTimesheet } from "../actions";
import { fmtH, fmtVar, PeriodNav, shortDate, StatusBadge } from "../shared";
import { PunchForm } from "./punch-form";

export const metadata = { title: "Timesheet" };

const dayTitle = (ymd: string) => new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));
const hhmm = (d: Date) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: DEFAULT_TZ }).format(d);

const errors: Record<string, string> = {
  exceptions: "Resolve the open exceptions before approving.",
  open: "This pay period hasn't finished yet. Approve it once the last day is over.",
  locked: "This pay period is locked.",
};

const activityLabel: Record<string, string> = {
  "timesheet.punch_add": "added a punch",
  "timesheet.punch_edit": "corrected a punch",
  "timesheet.punch_remove": "removed a punch",
  "timesheet.confirm_weak_verification": "confirmed card / password punches",
  "timesheet.confirm_outside_site": "confirmed off-site punches",
  "timesheet.approve": "approved the timesheet",
  "timesheet.reopen": "reopened the timesheet",
};

/** Figma T3: one employee's pay period: hours, attendance timeline, review queue, history. */
export default async function TimesheetDetailPage({ params, searchParams }: PageProps<"/timesheets/[employeeId]">) {
  const { active } = await requireRole("manager");
  const [{ employeeId }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(employeeId)) notFound();
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const ts = await withTenant(active.tenantId, (tx) => employeeTimesheet(tx, active.tenantId, employeeId, { period: str("period") }));
  if (!ts) notFound();

  const e = ts.employee;
  const name = `${e.firstName} ${e.lastName}`;
  const period = ts.period.startYmd;
  const base = `/timesheets/${e.id}?period=${period}`;
  const q = (extra: Record<string, string> = {}) => `/timesheets/${e.id}?${new URLSearchParams({ period, ...extra })}`;
  const editable = !ts.lock;
  const blocking = ts.calc.exceptions.length;
  const today = ymdIn(new Date());
  const view = str("view") === "exceptions" ? "exceptions" : "all";

  // Timeline: every day with punches or a rostered shift.
  const flagged = new Set(ts.calc.exceptions.flatMap((x) => ("punchIds" in x ? x.punchIds : [x.punchId])));
  const leaveOn = (d: string) => ts.leave.find((l) => l.startDate <= d && l.endDate >= d);
  const leaveDays = Array.from({ length: ts.period.days }, (_, i) => addDays(period, i)).filter((d) => leaveOn(d) && !isWeekend(d));
  const dayKeys = [...new Set([...ts.punches.map((p) => ymdIn(p.punchedAt)), ...ts.shifts.map((s) => ymdIn(s.startsAt)), ...leaveDays])].sort();
  const days = dayKeys
    .map((d) => ({ ymd: d, calc: ts.calc.days.find((x) => x.ymd === d), punches: ts.punches.filter((p) => ymdIn(p.punchedAt) === d), shifts: ts.shifts.filter((s) => ymdIn(s.startsAt) === d) }))
    .filter((d) => view === "all" || d.calc?.missingOut || d.punches.some((p) => flagged.has(p.id)) || ts.calc.exceptions.some((x) => "day" in x && x.day === d.ymd));
  const liveCount = ts.punches.filter((p) => !p.voidedAt).length;

  const editPunch = str("punch") && str("punch") !== "new" ? ts.punches.find((p) => p.id === str("punch") && !p.voidedAt) : null;
  const periodDays = Array.from({ length: ts.period.days }, (_, i) => addDays(period, i)).filter((d) => d <= today);
  const queue = ts.calc.exceptions.map((x) => reviewItem(x, { q, employeeId: e.id, period, editable }));

  return (
    <>
      <Link href={`/timesheets?period=${period}`} className="mb-3 inline-flex items-center gap-1.5 text-xs text-subtle hover:text-ink">
        <ArrowLeft className="size-3.5" /> Timesheets
      </Link>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <Avatar name={name} src={e.photoUrl} size={44} />
          <div className="min-w-0">
            <h1 className="text-2xl leading-[30px] font-semibold tracking-tight">{name}</h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-subtle">
              <span>{[ts.site?.name ?? "No site", e.jobTitle].filter(Boolean).join(" · ")}</span>
              <span className="text-faint">·</span>
              <PeriodNav label={ts.period.label} prev={ts.prev} next={ts.next} href={(p) => `/timesheets/${e.id}?period=${p}`} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={ts.status} />
          {editable && (
            <Link href={q({ punch: "new" })} scroll={false} className={buttonClass.secondary}>
              Add punch
            </Link>
          )}
          {editable && ts.status === "approved" ? (
            <form action={reopenTimesheet.bind(null, e.id, period)}>
              <button className={buttonClass.secondary}>Reopen</button>
            </form>
          ) : editable ? (
            <form action={approveTimesheet.bind(null, e.id, period)}>
              <button className={buttonClass.primary} disabled={!!blocking || !ts.ended} title={blocking ? "Resolve the exceptions first" : !ts.ended ? "The pay period hasn't finished" : undefined}>
                Approve timesheet
              </button>
            </form>
          ) : null}
        </div>
      </div>

      {sp.approved === "1" && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-success/20 bg-success-soft px-4 py-2.5 text-xs text-success">
          <CircleCheck className="size-4" /> Timesheet approved: {fmtH(ts.calc.worked)}.
        </div>
      )}
      {str("error") && errors[str("error")!] && (
        <p role="alert" className="mb-4 rounded-lg bg-danger-soft px-4 py-2.5 text-xs text-danger">
          {errors[str("error")!]}
        </p>
      )}
      {ts.lock && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-line bg-white px-4 py-2.5 text-xs text-subtle">
          <Lock className="size-4 text-primary" /> Pay period locked {shortDate(ts.lock.lockedAt)}
          {ts.lock.by ? ` by ${ts.lock.by}` : ""}. Hours are read-only.
        </div>
      )}
      {ts.changedSinceApproval && !ts.lock && (
        <div className="mb-4 rounded-lg border border-warning/30 bg-warning-soft px-4 py-2.5 text-xs text-warning">New punches arrived after this timesheet was approved. Check them and approve again.</div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Rostered hours" value={ts.calc.rostered.toFixed(1)} suffix="h" foot={`${ts.calc.shifts} shift${ts.calc.shifts === 1 ? "" : "s"}`} />
        <Kpi label="Calculated hours" value={ts.calc.worked.toFixed(1)} suffix="h" foot={`${ts.calc.ordinary.toFixed(1)} ordinary · ${ts.calc.overtime.toFixed(1)} overtime`} />
        <Kpi
          label="Variance"
          value={<span className={ts.calc.variance > 0.05 ? "text-warning" : undefined}>{fmtVar(ts.calc.variance).replace(" h", "")}</span>}
          suffix="h"
          foot={ts.calc.variance > 0.05 ? "Hours above the roster" : ts.calc.variance < -0.05 ? "Hours below the roster" : "Matches the roster"}
        />
        <Kpi label="Open exceptions" value={<span className={blocking ? "text-warning" : undefined}>{blocking}</span>} foot={blocking ? "Review before approval" : ts.approval ? `Approved ${shortDate(ts.approval.approvedAt)}${ts.approval.by ? ` by ${ts.approval.by}` : ""}` : "Ready to approve"} />
      </div>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <div>
              <h2 className="text-[15px] leading-6 font-semibold">Attendance timeline</h2>
              <p className="text-[11px] text-subtle">Device, mobile and manual evidence</p>
            </div>
            <span className="flex-1" />
            <nav className="flex rounded-md border border-line p-0.5 text-xs">
              {(["all", "exceptions"] as const).map((v) => (
                <Link key={v} href={v === "all" ? base : q({ view: v })} className={cn("rounded px-3 py-1", view === v ? "bg-pale font-medium text-navy" : "text-subtle hover:text-ink")}>
                  {v === "all" ? "All punches" : "Exceptions"}
                </Link>
              ))}
            </nav>
          </div>

          <div className="mt-3">
            {days.length === 0 && <p className="py-10 text-center text-xs text-subtle">{view === "all" ? "No shifts or punches in this pay period." : "No exceptions in this pay period."}</p>}
            {days.map((d) => (
              <section key={d.ymd} className="mb-1">
                <div className="flex h-8 items-center rounded-md bg-table-head px-3 text-[11px]">
                  <span className="font-medium text-ink">{dayTitle(d.ymd)}</span>
                  {d.shifts.length > 0 && (
                    <span className="ml-2 text-faint">
                      Rostered {d.shifts.map((s) => `${fmtTime(s.startsAt)}–${fmtTime(s.endsAt)}`).join(", ")}
                    </span>
                  )}
                  <span className="flex-1" />
                  <DaySummary leave={leaveOn(d.ymd)} calc={d.calc} hasPunches={d.punches.some((p) => !p.voidedAt)} past={d.ymd < today} q={q} ymd={d.ymd} editable={editable} />
                </div>
                <ul>
                  {d.punches.map((p) => {
                    const Icon = punchIcon(p);
                    return (
                      <li key={p.id} className={cn("flex items-center gap-4 border-b border-line-soft px-3 py-3 last:border-0", p.voidedAt && "opacity-55")}>
                        <span className={cn("w-11 text-[13px] font-semibold text-ink tabular-nums", p.voidedAt && "line-through")}>{hhmm(p.punchedAt)}</span>
                        <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-md", flagged.has(p.id) ? "bg-warning-soft text-warning" : "bg-canvas text-subtle")}>
                          <Icon className="size-4" strokeWidth={1.75} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={cn("block text-[13px] text-ink", p.voidedAt && "line-through")}>
                            {punchTypeLabel[p.type] ?? "Punch"}
                            {p.source === "manual" && " · Manual"}
                          </span>
                          <span className="block truncate text-[11px] text-subtle">{evidence(p)}</span>
                        </span>
                        <PunchBadge p={p} flagged={flagged.has(p.id)} />
                        {editable && !p.voidedAt ? (
                          <Link href={q({ punch: p.id })} scroll={false} className="text-[11px] font-medium text-navy hover:text-primary">
                            Edit
                          </Link>
                        ) : (
                          <span className="w-[22px]" />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          <div className="mt-3 flex items-center text-[11px] text-subtle">
            {liveCount} punch event{liveCount === 1 ? "" : "s"} · Australia/Sydney
            <span className="flex-1" />
            {active.role === "admin" && (
              <Link href="/audit" className="font-medium text-navy hover:text-primary">
                View audit log
              </Link>
            )}
          </div>
        </Card>

        <div className="grid gap-4">
          <Card className="p-5">
            <div className="flex items-center">
              <h2 className="text-[15px] font-semibold">Review queue</h2>
              <span className="flex-1" />
              {blocking > 0 ? <Badge tone="warning">{blocking} exception{blocking === 1 ? "" : "s"}</Badge> : <Badge tone="success">Clear</Badge>}
            </div>
            <ul className="mt-2">
              {queue.map((item, i) => (
                <li key={i} className="border-b border-line-soft py-3.5 last:border-0">
                  <p className="text-[13px] font-semibold text-ink">{item.title}</p>
                  <p className="mt-0.5 text-[11px] leading-4 text-subtle">{item.detail}</p>
                  <div className="mt-1.5">{item.action}</div>
                </li>
              ))}
              {ts.calc.overtime > 0.05 && (
                <li className="border-b border-line-soft py-3.5 last:border-0">
                  <p className="text-[13px] font-semibold text-ink">Overtime</p>
                  <p className="mt-0.5 text-[11px] leading-4 text-subtle">
                    {ts.calc.overtime.toFixed(1)} hours above the roster this period. Check the hours before approving.
                  </p>
                </li>
              )}
              {queue.length === 0 && ts.calc.overtime <= 0.05 && <li className="py-3.5 text-[11px] text-subtle">Nothing to review. The punches match the roster.</li>}
            </ul>
          </Card>

          <Card className="p-5">
            <div className="flex items-center">
              <h2 className="text-[15px] font-semibold">Payroll export</h2>
              <span className="flex-1" />
              <Badge tone="neutral">Not connected</Badge>
            </div>
            <p className="mt-3 text-[13px] font-medium text-ink">{name}</p>
            <p className="text-[11px] text-subtle">{e.payrollExternalId ? `Payroll ID ${e.payrollExternalId}` : "Not mapped to a payroll employee yet"}</p>
            <p className="mt-3 text-[11px] text-subtle">Approved hours are sent with the pay period once Xero, MYOB or QuickBooks is connected.</p>
          </Card>

          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Latest activity</h2>
            <ul className="mt-3 grid gap-3">
              {ts.activity.map((a, i) => (
                <li key={i} className="flex gap-2.5">
                  <Avatar name={a.actor ?? "System"} src={a.photoUrl} size={24} />
                  <span>
                    <span className="block text-[12px] text-ink">
                      {a.actor ?? "System"} {activityLabel[a.action] ?? a.action}
                    </span>
                    <span className="block text-[11px] text-subtle">
                      {shortDate(a.createdAt)}, {fmtTime(a.createdAt)}
                      {typeof a.meta?.reason === "string" && " · Reason recorded"}
                    </span>
                  </span>
                </li>
              ))}
              {ts.activity.length === 0 && <li className="text-[11px] text-subtle">No changes yet. Edits and approvals appear here.</li>}
            </ul>
          </Card>
        </div>
      </div>

      {editable && (str("punch") === "new" || editPunch) && (
        <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={editPunch ? "Edit punch" : "Add punch"}>
          <Link href={base} scroll={false} className="absolute inset-0 bg-ink/30" aria-label="Close" />
          <aside className="relative flex h-full w-full max-w-md flex-col overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="mb-1 flex items-center">
              <h2 className="text-lg font-semibold">{editPunch ? "Edit punch" : "Add punch"}</h2>
              <span className="flex-1" />
              <Link href={base} scroll={false} aria-label="Close" className="rounded-md p-1.5 text-subtle hover:bg-canvas">
                <X className="size-5" />
              </Link>
            </div>
            <p className="mb-5 text-xs text-subtle">
              {name} · {ts.period.label}
            </p>
            {editPunch && (
              <div className="mb-5 rounded-lg border border-line bg-canvas px-4 py-3 text-xs">
                <p className="text-[11px] text-subtle">Original evidence</p>
                <p className="mt-0.5 font-medium text-ink">
                  {dayTitle(ymdIn(editPunch.punchedAt))}, {hhmm(editPunch.punchedAt)} · {punchTypeLabel[editPunch.type] ?? "Punch"}
                </p>
                <p className="text-[11px] text-subtle">{evidence(editPunch)}</p>
              </div>
            )}
            <PunchForm
              employeeId={e.id}
              period={period}
              days={periodDays.map((d) => ({ value: d, label: dayTitle(d) }))}
              initial={
                editPunch
                  ? { punchId: editPunch.id, type: ["in", "out", "break_start", "break_end"].includes(editPunch.type) ? editPunch.type : "in", day: ymdIn(editPunch.punchedAt), time: hhmm(editPunch.punchedAt) }
                  : newPunchDefaults(str("type"), str("day"), periodDays, period, ts.shifts)
              }
            />
          </aside>
        </div>
      )}
    </>
  );
}

type TimelinePunch = EmployeeTimesheet["punches"][number];

/** A new punch starts from the rostered start (clock in) or end (anything else) of that day's shift. */
function newPunchDefaults(type: string | undefined, day: string | undefined, periodDays: string[], period: string, shifts: EmployeeTimesheet["shifts"]) {
  const t = type && ["in", "out", "break_start", "break_end"].includes(type) ? type : "out";
  const d = day && periodDays.includes(day) ? day : (periodDays.at(-1) ?? period);
  const shift = shifts.find((s) => ymdIn(s.startsAt) === d);
  return { type: t, day: d, time: shift ? hhmm(t === "in" ? shift.startsAt : shift.endsAt) : t === "in" ? "08:00" : "17:00" };
}

function punchIcon(p: TimelinePunch): LucideIcon {
  if (p.source === "manual") return PenLine;
  if (p.source === "mobile" || p.source === "web") return Smartphone;
  if (p.verifyMode === "face") return ScanFace;
  if (p.verifyMode === "fingerprint" || p.verifyMode === "palm") return Fingerprint;
  if (p.verifyMode === "card") return CreditCard;
  if (p.verifyMode === "password") return KeyRound;
  return Clock3;
}

function evidence(p: TimelinePunch) {
  if (p.source === "manual") return `Added by ${p.editor ?? "a manager"}${p.reason ? ` · “${p.reason}”` : ""}`;
  if (p.source === "mobile") return `Mobile app · ${p.withinGeofence === false ? "Outside the site boundary" : p.withinGeofence ? "Inside the site geofence" : "No location"}`;
  const parts = [p.device ?? "Terminal", p.verifyMode ? `${verifyLabel[p.verifyMode]}${p.verifyMode === "card" || p.verifyMode === "password" ? " used instead of face" : " verified"}` : null];
  if (p.voidedAt && p.reason) parts.push(`“${p.reason}”`);
  return parts.filter(Boolean).join(" · ");
}

function PunchBadge({ p, flagged }: { p: TimelinePunch; flagged: boolean }) {
  if (p.voidedAt) return <Badge tone="neutral">{p.replacedById ? "Replaced" : "Removed"}</Badge>;
  if (p.afterLock) return <Badge tone="warning">After lock</Badge>;
  if (p.source === "manual") return <Badge tone="neutral">Edited</Badge>;
  if (flagged && p.source === "mobile") return <Badge tone="danger">Off site</Badge>;
  if (flagged && (p.verifyMode === "card" || p.verifyMode === "password")) return <Badge tone="warning">Weak verify</Badge>;
  if (flagged && p.type === "out") return <Badge tone="warning">No clock-in</Badge>;
  if (flagged) return <Badge tone="warning">No clock-out</Badge>;
  if (p.reviewedAt) return <Badge tone="success">Confirmed</Badge>;
  if (p.source === "mobile") return <Badge tone="info">On site</Badge>;
  return <Badge tone="success">Verified</Badge>;
}

function DaySummary({ leave, calc, hasPunches, past, q, ymd, editable }: { leave?: { type: string; partDay: boolean; hours: string }; calc?: { worked: number; ordinary: number; overtime: number; missingOut: boolean; inProgress: boolean; autoBreak: boolean; rostered: number }; hasPunches: boolean; past: boolean; q: (x?: Record<string, string>) => string; ymd: string; editable: boolean }) {
  if (calc?.missingOut) return <span className="font-medium text-warning">Missing clock-out</span>;
  if (calc?.inProgress) return <span className="font-medium text-primary">On shift now</span>;
  if (leave && !hasPunches) return <span className="font-medium text-primary">{leave.type}{leave.partDay ? ` · ${Number(leave.hours)} h` : ""}</span>;
  if (!hasPunches)
    return past ? (
      editable ? (
        <Link href={q({ punch: "new", type: "in", day: ymd })} scroll={false} className="font-medium text-danger hover:underline">
          No punches · add
        </Link>
      ) : (
        <span className="font-medium text-danger">No punches</span>
      )
    ) : (
      <span className="text-faint">Upcoming</span>
    );
  if (!calc) return null;
  return (
    <span className="font-medium text-success">
      {fmtH(calc.ordinary)} ordinary
      {calc.overtime > 0.05 && <span className="text-warning"> · {fmtH(calc.overtime)} overtime</span>}
      {calc.autoBreak && <span className="font-normal text-faint"> · break deducted</span>}
    </span>
  );
}

function reviewItem(x: TsException, ctx: { q: (x?: Record<string, string>) => string; employeeId: string; period: string; editable: boolean }) {
  const link = (href: string, label: string) =>
    ctx.editable ? (
      <Link href={href} scroll={false} className={buttonClass.link}>
        {label} <ArrowRight className="size-3" />
      </Link>
    ) : null;
  const confirm = (kind: "weak_verification" | "outside_site", label: string) =>
    ctx.editable ? (
      <form action={confirmEvidence.bind(null, ctx.employeeId, ctx.period, kind)}>
        <button className={buttonClass.link}>
          {label} <ArrowRight className="size-3" />
        </button>
      </form>
    ) : null;
  switch (x.kind) {
    case "missing_out":
      return { title: "Missing clock-out", detail: `Clocked in ${dayTitle(x.day)} with no clock-out, so the day counts no hours yet.`, action: link(ctx.q({ punch: "new", type: "out", day: x.day }), "Add clock-out") };
    case "missing_in":
      return { title: "Missing clock-in", detail: `A clock-out on ${dayTitle(x.day)} has no matching clock-in.`, action: link(ctx.q({ punch: "new", type: "in", day: x.day }), "Add clock-in") };
    case "weak_verification":
      return { title: "Weak verification", detail: `${x.punchIds.length} punch${x.punchIds.length === 1 ? "" : "es"} used a card or password, which doesn't prove who punched. Confirm with the supervisor.`, action: confirm("weak_verification", "Confirm punches") };
    case "outside_site":
      return { title: "Clocked in off site", detail: `${x.punchIds.length} mobile punch${x.punchIds.length === 1 ? " was" : "es were"} outside the site boundary.`, action: confirm("outside_site", "Confirm location") };
  }
}
