import { CircleCheck, Lock, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";
import { Avatar, buttonClass, Card, cn, EmptyState, Kpi, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/session";
import { periodTimesheets } from "@/lib/timesheets";
import { approveSelected, lockPeriod, unlockPeriod } from "./actions";
import { fmtH, fmtVar, PeriodNav, shortDate, StatusBadge } from "./shared";

export const metadata = { title: "Timesheets" };

const errors: Record<string, string> = {
  open: "The pay period hasn't finished yet. Lock it once the last day is over.",
  unapproved: "Approve every timesheet before locking the pay period.",
  locked: "This pay period is already locked.",
  reason: "Give a reason for unlocking the pay period.",
};

/** Figma T2: timesheets by pay period, bulk approve, T5 lock. */
export default async function TimesheetsPage({ searchParams }: PageProps<"/timesheets">) {
  const { active } = await requireRole("manager");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const filter = str("site") && /^[0-9a-f-]{36}$/.test(str("site")!) ? str("site")! : "";
  const t = await withTenant(active.tenantId, (tx) => periodTimesheets(tx, active.tenantId, { period: str("period"), siteId: filter || undefined }));
  const period = t.period.startYmd;
  const q = (extra: Record<string, string> = {}) => `/timesheets?${new URLSearchParams({ period, ...(filter ? { site: filter } : {}), ...extra })}`;
  const approvable = (r: (typeof t.rows)[number]) => t.ended && !t.lock && r.status === "needs_review";
  const remaining = t.rows.length - t.approved;
  const lockChecks = [
    { ok: t.ended, label: t.ended ? "Pay period has finished" : `Pay period ends ${shortDate(new Date(t.period.end.getTime() - 1))}` },
    { ok: t.withExceptions.length === 0, label: t.withExceptions.length ? `${t.withExceptions.length} timesheet${t.withExceptions.length === 1 ? " has" : "s have"} open exceptions` : "No open exceptions" },
    { ok: remaining === 0, label: remaining ? `${remaining} of ${t.rows.length} timesheets still to approve` : `All ${t.rows.length} timesheets approved` },
  ];
  const canLock = !t.lock && lockChecks.every((c) => c.ok) && !filter;
  const state = t.lock ? `Locked ${shortDate(t.lock.lockedAt)}${t.lock.by ? ` by ${t.lock.by}` : ""}` : t.ended ? "Pay period ended · ready for review" : "Pay period open";

  return (
    <>
      <PageHeader
        title="Timesheets"
        meta={
          <>
            <PeriodNav label={t.period.label} prev={t.prev} next={t.next} href={(p) => `/timesheets?period=${p}${filter ? `&site=${filter}` : ""}`} />
            <span className="text-faint">·</span>
            <span>{state}</span>
          </>
        }
        actions={
          t.lock ? (
            active.role === "admin" ? (
              <Link href={q({ unlock: "1" })} scroll={false} className={buttonClass.secondary}>
                Unlock period
              </Link>
            ) : null
          ) : (
            <>
              <button form="approve-form" className={buttonClass.primary} disabled={!t.rows.some(approvable)}>
                Approve selected
              </button>
              <Link href={q({ lock: "1" })} scroll={false} className={buttonClass.secondary}>
                Lock period
              </Link>
            </>
          )
        }
      />

      {sp.approved && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-success/20 bg-success-soft px-4 py-2.5 text-xs text-success">
          <CircleCheck className="size-4" /> {sp.approved} timesheet{sp.approved === "1" ? "" : "s"} approved.
          {sp.skipped && sp.skipped !== "0" && <span className="text-subtle">{sp.skipped} skipped because they have open exceptions.</span>}
        </div>
      )}
      {sp.locked === "1" && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-success/20 bg-success-soft px-4 py-2.5 text-xs text-success">
          <Lock className="size-4" /> Pay period locked. Hours are final and ready for payroll.
        </div>
      )}
      {str("error") && errors[str("error")!] && !sp.lock && !sp.unlock && (
        <p role="alert" className="mb-4 rounded-lg bg-danger-soft px-4 py-2.5 text-xs text-danger">
          {errors[str("error")!]}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Timesheets" value={t.rows.length} foot="This pay period" />
        <Kpi label="Approved" value={t.approved} foot={remaining ? `${remaining} remaining review` : t.rows.length ? "All approved" : "Nothing to approve"} />
        <Kpi
          label="Open exceptions"
          value={<span className={t.withExceptions.length ? "text-warning" : undefined}>{t.withExceptions.reduce((n, r) => n + r.calc.exceptions.length, 0)}</span>}
          foot={
            t.withExceptions.length
              ? t.withExceptions
                  .slice(0, 2)
                  .map((r) => `${r.employee.firstName} ${r.employee.lastName}`)
                  .join(", ") + (t.withExceptions.length > 2 ? ` +${t.withExceptions.length - 2}` : "")
              : "Nothing blocking approval"
          }
        />
        <Kpi
          label="Payroll connection"
          value={<span className="text-xl leading-[38px] text-subtle">Not connected</span>}
          foot={
            active.role === "admin" ? (
              <Link href="/integrations" className={buttonClass.link}>
                Connect Xero, MYOB or QuickBooks
              </Link>
            ) : (
              "An admin can connect payroll"
            )
          }
        />
      </div>

      <nav className="mt-6 mb-4 flex flex-wrap gap-2 text-xs" aria-label="Filter by site">
        {[{ id: "", name: "All sites" }, ...t.sites].map((s) => (
          <Link
            key={s.id}
            href={`/timesheets?${new URLSearchParams({ period, ...(s.id ? { site: s.id } : {}) })}`}
            className={cn("rounded-md border px-3 py-1.5", filter === s.id ? "border-pale bg-pale font-medium text-navy" : "border-line bg-white text-ink hover:bg-canvas")}
          >
            {s.name}
          </Link>
        ))}
      </nav>

      <Card className="overflow-hidden">
        {t.rows.length === 0 ? (
          <EmptyState icon={<Users className="size-5" />} title="No timesheets" detail="Nobody was rostered or clocked in during this pay period." />
        ) : (
          <form id="approve-form" action={approveSelected.bind(null, period, filter)}>
            <div className="overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead>
                  <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                    <th className="h-10 w-10 pl-4 font-medium">
                      <span className="sr-only">Select</span>
                    </th>
                    <th className="px-3 font-medium">Employee</th>
                    <th className="px-3 font-medium">Rostered</th>
                    <th className="px-3 font-medium">Actual</th>
                    <th className="px-3 font-medium">Variance</th>
                    <th className="px-3 font-medium">Exceptions</th>
                    <th className="px-3 font-medium">Status</th>
                    <th className="px-4 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r) => {
                    const name = `${r.employee.firstName} ${r.employee.lastName}`;
                    return (
                      <tr key={r.employee.id} className="border-b border-line-soft">
                        <td className="pl-4">
                          {!t.lock && (
                          <input
                            type="checkbox"
                            name="id"
                            value={r.employee.id}
                            disabled={!approvable(r)}
                            defaultChecked={approvable(r)}
                            aria-label={`Select ${name}`}
                            className="size-4 accent-[#092d72] disabled:opacity-30"
                          />
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="flex items-center gap-3">
                            <Avatar name={name} src={r.employee.photoUrl} size={28} />
                            <span>
                              <span className="block text-[13px] font-medium text-ink">{name}</span>
                              <span className="block text-[11px] text-subtle">{r.site}</span>
                            </span>
                          </span>
                        </td>
                        <td className="px-3 text-ink">{fmtH(r.calc.rostered)}</td>
                        <td className="px-3 text-ink">{fmtH(r.calc.worked)}</td>
                        <td className={cn("px-3", r.calc.variance > 0.05 ? "text-warning" : "text-ink")}>{fmtVar(r.calc.variance)}</td>
                        <td className={cn("px-3", r.calc.exceptions.length ? "font-medium text-danger" : "text-ink")}>{r.calc.exceptions.length}</td>
                        <td className="px-3">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="px-4">
                          <Link href={`/timesheets/${r.employee.id}?period=${period}`} className={cn(buttonClass.secondary, "h-8 w-[74px] text-xs")}>
                            View
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center px-4 py-3 text-[11px] text-subtle">
              Showing {t.rows.length} record{t.rows.length === 1 ? "" : "s"}
              <span className="flex-1" />
              {t.approved} of {t.rows.length} approved
            </div>
          </form>
        )}
      </Card>
      <p className="mt-3 text-[11px] text-subtle">
        Rows with open exceptions need review before approval. Hours run from clock-in (or the rostered start, if earlier by up to 30 min) to clock-out, less punched breaks or the rostered break when none was punched. Ordinary hours are capped at the rostered hours each day (7.6 h if unrostered); overtime under 15 min a day is treated as rounding.
      </p>

      {sp.lock === "1" && !t.lock && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Lock pay period">
          <Link href={q()} scroll={false} className="absolute inset-0 bg-ink/30" aria-label="Close" />
          <form action={lockPeriod.bind(null, period)} className="relative w-full max-w-md rounded-card bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-semibold">Lock {t.period.label}?</h2>
            <p className="mt-1 text-xs text-subtle">Locked hours are final. Nobody can add, edit or approve punches in this pay period unless an admin unlocks it.</p>
            <ul className="mt-4 rounded-lg border border-line text-xs">
              {lockChecks.map((c) => (
                <li key={c.label} className="flex items-center gap-2.5 border-b border-line-soft px-4 py-2.5 last:border-0">
                  {c.ok ? <CircleCheck className="size-4 text-success" /> : <TriangleAlert className="size-4 text-warning" />}
                  <span className={c.ok ? "text-ink" : "text-warning"}>{c.label}</span>
                </li>
              ))}
            </ul>
            {filter && <p className="mt-3 text-[11px] text-subtle">Locking applies to every site. Clear the site filter to lock the whole pay period.</p>}
            {str("error") && errors[str("error")!] && <p className="mt-3 rounded-md bg-danger-soft px-3 py-2 text-xs text-danger">{errors[str("error")!]}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Link href={q()} scroll={false} className={buttonClass.secondary}>
                Cancel
              </Link>
              <button className={buttonClass.primary} disabled={!canLock}>
                <Lock className="size-4" /> Lock pay period
              </button>
            </div>
          </form>
        </div>
      )}

      {sp.unlock === "1" && t.lock && active.role === "admin" && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Unlock pay period">
          <Link href={q()} scroll={false} className="absolute inset-0 bg-ink/30" aria-label="Close" />
          <form action={unlockPeriod.bind(null, period)} className="relative w-full max-w-md rounded-card bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-semibold">Unlock {t.period.label}?</h2>
            <p className="mt-1 text-xs text-subtle">Managers can change punches again. If hours were already sent to payroll, correct them there too.</p>
            <label className="mt-4 grid gap-1.5 text-xs text-ink">
              Reason
              <textarea name="reason" required minLength={5} rows={3} className="rounded-md border border-line px-3 py-2 text-sm outline-none focus:border-primary focus:ring-3 focus:ring-primary/15" placeholder="e.g. Late terminal upload for Parramatta" />
            </label>
            {str("error") === "reason" && <p className="mt-2 text-xs text-danger">{errors.reason}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Link href={q()} scroll={false} className={buttonClass.secondary}>
                Cancel
              </Link>
              <button className={buttonClass.primary}>Unlock period</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
