import { CalendarCheck, CalendarDays, CircleCheck } from "lucide-react";
import Link from "next/link";
import { Avatar, Badge, buttonClass, Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { balanceSource, type LeaveStatus, leaveQueue } from "@/lib/leave";
import { leaveRange } from "@/lib/leave-calc";
import { requireRole } from "@/lib/session";
import { fmtAgo } from "@/lib/format";
import { approveLeave, declineLeave } from "./actions";

export const metadata = { title: "Leave" };

const tabs: { key: LeaveStatus | "all"; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "declined", label: "Declined" },
  { key: "all", label: "All requests" },
];
const statusTone = { pending: "warning", approved: "success", declined: "danger", cancelled: "neutral" } as const;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const impactText = (n: number) => (n === 0 ? "No roster impact" : n === 1 ? "One rostered shift affected" : `${n} rostered shifts affected`);

/** Figma L3: leave requests with balance and roster impact; L5 approve dialog; decline with a comment. */
export default async function LeavePage({ searchParams }: PageProps<"/leave">) {
  const { active } = await requireRole("manager");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const filter = str("site") && /^[0-9a-f-]{36}$/.test(str("site")!) ? str("site")! : "";
  const status = (tabs.find((t) => t.key === str("status"))?.key ?? "pending") as LeaveStatus | "all";
  const q = await withTenant(active.tenantId, (tx) => leaveQueue(tx, { status, siteId: filter || undefined }));
  const href = (extra: Record<string, string> = {}) => `/leave?${new URLSearchParams({ status, ...(filter ? { site: filter } : {}), ...extra })}`;
  const approving = q.rows.find((r) => r.id === str("approve") && r.status === "pending");
  const declining = q.rows.find((r) => r.id === str("decline") && r.status === "pending");
  const source = q.rows.find((r) => r.balance)?.balance;

  return (
    <>
      <PageHeader
        title="Leave requests"
        meta="Review balances, coverage and the impact on published shifts."
        actions={
          <Link href="/leave/calendar" className={buttonClass.secondary}>
            <CalendarDays className="size-4" /> Leave calendar
          </Link>
        }
      />

      {str("done") === "approved" && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-success/20 bg-success-soft px-4 py-2.5 text-xs text-success">
          <CircleCheck className="size-4" /> Leave approved. It now shows on the roster and goes to payroll with the pay period.
        </div>
      )}
      {str("done") === "declined" && <div className="mb-4 rounded-lg border border-line bg-white px-4 py-2.5 text-xs text-subtle">Leave declined. Your comment is shown to the employee.</div>}
      {str("done") === "stale" && <div className="mb-4 rounded-lg bg-warning-soft px-4 py-2.5 text-xs text-warning">That request was already decided or withdrawn.</div>}

      <nav className="mb-5 flex flex-wrap gap-2 text-xs" aria-label="Status">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/leave?${new URLSearchParams({ status: t.key, ...(filter ? { site: filter } : {}) })}`}
            className={cn("rounded-md border px-3 py-1.5", status === t.key ? "border-pale bg-pale font-medium text-navy" : "border-line bg-white text-ink hover:bg-canvas")}
          >
            {t.label}
            {t.key === "pending" && q.counts.pending > 0 && <span className="ml-1.5">{q.counts.pending}</span>}
          </Link>
        ))}
      </nav>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid gap-4">
          {q.rows.length === 0 && (
            <Card>
              <EmptyState
                icon={<CalendarCheck className="size-5" />}
                title={status === "pending" ? "No pending leave" : "No requests"}
                detail={status === "pending" ? "New requests from your team appear here for approval." : "Nothing matches this filter."}
              />
            </Card>
          )}
          {q.rows.map((r) => {
            const name = `${r.firstName} ${r.lastName}`;
            const affected = r.partDay ? 0 : r.affectedShiftIds.length;
            return (
              <Card key={r.id} className="p-5">
                <div className="flex items-center gap-3">
                  <Avatar name={name} src={r.photoUrl} size={32} />
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-ink">{name}</p>
                    <p className="text-[11px] text-subtle">{r.site ?? "No site"}</p>
                  </div>
                  <span className="flex-1" />
                  {status === "all" || r.status !== "pending" ? <Badge tone={statusTone[r.status]}>{r.status[0].toUpperCase() + r.status.slice(1)}</Badge> : null}
                  <Badge tone="neutral">{r.type}</Badge>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-subtle">
                      {leaveRange(r.startDate, r.endDate)} · {r.partDay ? `${r.hours.toFixed(1)} h part day` : `${plural(r.days, "day")} · ${r.hours.toFixed(1)} h`}
                    </p>
                    {r.status === "pending" && <p className={cn("mt-1 text-[13px] font-medium", affected ? "text-warning" : "text-success")}>{impactText(affected)}</p>}
                  </div>
                  <div>
                    <p className="text-xs text-subtle">Available balance</p>
                    <p className="mt-1 text-[15px] font-semibold text-ink">
                      {!r.tracksBalance ? "Not applicable" : r.balance ? `${r.balance.hours.toFixed(1)} h` : "Not available"}
                      {r.balance && r.status === "pending" && r.hours > r.balance.hours && <span className="ml-2 text-xs font-medium text-danger">exceeds by {(r.hours - r.balance.hours).toFixed(1)} h</span>}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-end gap-3">
                  <div className="min-w-0 flex-1 text-xs text-subtle">
                    {r.note && <p className="text-ink/80">{r.note}</p>}
                    {r.status !== "pending" && (
                      <p className="mt-1">
                        {r.status === "cancelled" ? "Withdrawn by the employee" : `${r.status === "approved" ? "Approved" : "Declined"}${r.decidedBy ? ` by ${r.decidedBy}` : ""}${r.decidedAt ? ` · ${fmtAgo(r.decidedAt)}` : ""}`}
                        {r.decisionComment && ` · “${r.decisionComment}”`}
                      </p>
                    )}
                  </div>
                  {r.status === "pending" && (
                    <>
                      <Link href={href({ decline: r.id })} scroll={false} className={cn(buttonClass.secondary, "w-[86px]")}>
                        Decline
                      </Link>
                      <Link href={href({ approve: r.id })} scroll={false} className={cn(buttonClass.primary, "w-[86px]")}>
                        Approve
                      </Link>
                    </>
                  )}
                </div>
              </Card>
            );
          })}
          {q.rows.length > 0 && (
            <p className="text-[11px] text-subtle">
              Showing {q.rows.length} {status === "all" ? "" : `${status} `}request{q.rows.length === 1 ? "" : "s"}
            </p>
          )}
        </div>

        <Card className="p-5">
          <span className="flex size-9 items-center justify-center rounded-lg bg-pale text-primary">
            <CalendarCheck className="size-[18px]" />
          </span>
          <h2 className="mt-3 text-[15px] font-semibold">Before you approve</h2>
          <p className="mt-1.5 text-xs leading-5 text-subtle">Check the balance and arrange cover for affected shifts. Approving can turn those shifts into open shifts for others to claim.</p>
          <dl className="mt-4 border-t border-line-soft text-xs">
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-subtle">Balance source</dt>
              <dd className="text-right font-medium text-ink">{balanceSource(source?.source)}</dd>
            </div>
            {source && (
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-subtle">Last refreshed</dt>
                <dd className="font-medium text-ink">{fmtAgo(source.updatedAt)}</dd>
              </div>
            )}
          </dl>
          <p className="mt-2 text-[11px] leading-4 text-subtle">Approved leave is included with the pay period export once payroll is connected.</p>
        </Card>
      </div>

      {approving && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Approve leave">
          <Link href={href()} scroll={false} className="absolute inset-0 bg-ink/30" aria-label="Close" />
          <form action={approveLeave.bind(null, approving.id, filter)} className="relative w-full max-w-md rounded-card bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-semibold">Approve {approving.firstName}’s leave?</h2>
            <p className="mt-1 text-xs text-subtle">
              {approving.type} · {leaveRange(approving.startDate, approving.endDate, true)}
            </p>
            <dl className="mt-4 rounded-lg border border-line text-xs">
              {[
                ["Duration", approving.partDay ? `${approving.hours.toFixed(1)} h part day` : `${plural(approving.days, "day")} · ${approving.hours.toFixed(1)} h`],
                ["Available balance", !approving.tracksBalance ? "Not applicable" : approving.balance ? `${approving.balance.hours.toFixed(1)} h` : "Not available"],
                ["Roster impact", approving.partDay || !approving.affectedShiftIds.length ? "No shifts affected" : `${plural(approving.affectedShiftIds.length, "shift")} need cover`],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-line-soft px-4 py-2.5 last:border-0">
                  <dt className="text-subtle">{k}</dt>
                  <dd className="font-medium text-ink">{v}</dd>
                </div>
              ))}
            </dl>
            {!approving.partDay && approving.affectedShiftIds.length > 0 && (
              <label className="mt-4 flex items-start gap-2.5 text-xs text-ink">
                <input type="checkbox" name="makeOpen" defaultChecked className="mt-0.5 size-4 accent-[#092d72]" />
                <span>
                  Make the affected shifts open shifts
                  <span className="block text-[11px] text-subtle">Other staff can claim them, and they stop counting as {approving.firstName}’s rostered hours.</span>
                </span>
              </label>
            )}
            <label className="mt-4 grid gap-1.5 text-xs text-ink">
              Comment (optional)
              <input name="comment" maxLength={300} className="h-10 rounded-md border border-line px-3 text-sm outline-none focus:border-primary focus:ring-3 focus:ring-primary/15" placeholder="Enjoy the break" />
            </label>
            <p className="mt-4 text-xs text-subtle">The request is marked approved and included with the pay period export.</p>
            <div className="mt-5 flex justify-end gap-2">
              <Link href={href()} scroll={false} className={buttonClass.secondary}>
                Cancel
              </Link>
              <button className={buttonClass.primary}>Approve leave</button>
            </div>
          </form>
        </div>
      )}

      {declining && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Decline leave">
          <Link href={href()} scroll={false} className="absolute inset-0 bg-ink/30" aria-label="Close" />
          <form action={declineLeave.bind(null, declining.id, filter)} className="relative w-full max-w-md rounded-card bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-semibold">Decline {declining.firstName}’s leave?</h2>
            <p className="mt-1 text-xs text-subtle">
              {declining.type} · {leaveRange(declining.startDate, declining.endDate, true)}
            </p>
            <label className="mt-4 grid gap-1.5 text-xs text-ink">
              Reason for the employee
              <textarea name="comment" required minLength={3} maxLength={300} rows={3} className="rounded-md border border-line px-3 py-2 text-sm outline-none focus:border-primary focus:ring-3 focus:ring-primary/15" placeholder="e.g. Two people are already off that week. Could you move it to the following week?" />
            </label>
            {str("error") === "comment" && <p className="mt-2 text-xs text-danger">Add a short reason so they know what to change.</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Link href={href()} scroll={false} className={buttonClass.secondary}>
                Cancel
              </Link>
              <button className="inline-flex h-9 items-center justify-center rounded-md bg-danger px-4 text-[13px] font-medium text-white hover:bg-danger/90">Decline leave</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
