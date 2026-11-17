import { eq } from "drizzle-orm";
import { CircleHelp, Users } from "lucide-react";
import { Badge, Card, EmptyState, Kpi, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { tenants } from "@/db/schema";
import { myEmployee } from "@/lib/employee";
import { fmtTime, verifyLabel } from "@/lib/format";
import { ymdIn } from "@/lib/roster";
import { requireRole } from "@/lib/session";
import { employeeTimesheet } from "@/lib/timesheets";
import { payPeriodAt } from "@/lib/workforce";
import { PeriodNav, shortDate } from "../../timesheets/shared";

export const metadata = { title: "My timesheets" };

const dayLabel = (ymd: string) => new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));
const approvalText = { locked: ["Approved", "Pay period locked"], approved: ["Approved", "Ready for payroll"], exceptions: ["In review", "Your manager is checking a punch"], needs_review: ["Pending", "Waiting for your manager"], in_progress: ["In progress", "Pay period still open"] } as const;

/** Figma EW6: the employee's own hours and punch evidence. Read-only; managers make corrections. */
export default async function MyTimesheetsPage({ searchParams }: PageProps<"/me/timesheets">) {
  const { user, active } = await requireRole("employee");
  const sp = await searchParams;
  const data = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return null;
    const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, active.tenantId));
    const current = payPeriodAt(tenant.payPeriodStart, tenant.payPeriodDays);
    return employeeTimesheet(tx, active.tenantId, me.e.id, { period: typeof sp.period === "string" ? sp.period : current.startYmd });
  });
  if (!data) {
    return (
      <Card>
        <EmptyState icon={<Users className="size-5" />} title="Your employee profile isn't linked yet" detail="Ask your manager to link your login to your employee record." />
      </Card>
    );
  }
  const t = data;
  const flaggedDays = new Set(t.calc.exceptions.flatMap((x) => ("day" in x ? [x.day] : x.punchIds.map((id) => ymdIn(t.punches.find((p) => p.id === id)!.punchedAt)))));
  const days = t.calc.days.filter((d) => d.worked > 0 || d.missingOut || d.inProgress || t.punches.some((p) => ymdIn(p.punchedAt) === d.ymd));
  const worked = t.calc.days.filter((d) => d.worked > 0).length;
  const [approval, approvalFoot] = approvalText[t.status];
  const approvedTimesheet = t.status === "approved" || t.status === "locked";

  return (
    <>
      <PageHeader
        title="My timesheets"
        meta={
          <>
            <span>Your hours, punch evidence and approval status ·</span>
            <PeriodNav label={t.period.label} prev={t.prev} next={t.next} href={(p) => `/me/timesheets?period=${p}`} />
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi label={t.ended ? "Pay period" : "Current period"} value={`${t.calc.worked.toFixed(1)} h`} foot={`${t.calc.ordinary.toFixed(1)} ordinary · ${t.calc.overtime.toFixed(1)} overtime`} />
        <Kpi label="Shifts worked" value={`${worked} / ${t.calc.shifts}`} foot={t.ended ? "This pay period" : "So far this pay period"} />
        <Kpi label="Approval" value={approval} foot={t.approval ? `${approvalFoot} · ${shortDate(t.approval.approvedAt)}` : approvalFoot} />
      </div>

      <Card className="mt-5 overflow-hidden">
        {days.length === 0 ? (
          <p className="px-5 py-10 text-center text-xs text-subtle">No punches in this pay period yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                  <th className="h-10 px-4 font-medium">Date</th>
                  <th className="px-3 font-medium">Rostered</th>
                  <th className="px-3 font-medium">Punches</th>
                  <th className="px-3 font-medium">Hours</th>
                  <th className="px-3 font-medium">Break</th>
                  <th className="px-3 font-medium">Evidence</th>
                  <th className="px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => {
                  const ps = t.punches.filter((p) => ymdIn(p.punchedAt) === d.ymd && !p.voidedAt);
                  const shift = t.shifts.find((s) => ymdIn(s.startsAt) === d.ymd);
                  const manual = ps.find((p) => p.source === "manual");
                  const first = ps[0];
                  const evidence = manual
                    ? "Manager correction · reason recorded"
                    : first?.source === "terminal"
                      ? `${first.device ?? "Site terminal"} · ${first.verifyMode ? verifyLabel[first.verifyMode] : "—"}`
                      : first
                        ? `${first.source === "web" ? "Browser" : "Mobile app"} · ${first.withinGeofence ? "On site" : "Location checked"}`
                        : "—";
                  const ins = ps.filter((p) => p.type === "in").map((p) => fmtTime(p.punchedAt));
                  const outs = ps.filter((p) => p.type === "out").map((p) => fmtTime(p.punchedAt));
                  const status: [string, "success" | "warning" | "danger" | "neutral" | "info"] = d.missingOut
                    ? ["Missing clock-out", "danger"]
                    : flaggedDays.has(d.ymd)
                      ? ["Review", "warning"]
                      : d.inProgress
                        ? ["On shift", "info"]
                        : approvedTimesheet
                          ? ["Approved", "success"]
                          : ["Pending", "warning"];
                  return (
                    <tr key={d.ymd} className="border-b border-line-soft">
                      <td className="h-12 px-4 text-[13px] font-medium text-ink">{dayLabel(d.ymd)}</td>
                      <td className="px-3 text-[13px] text-ink">{shift ? `${fmtTime(shift.startsAt)}–${fmtTime(shift.endsAt)}` : "Not rostered"}</td>
                      <td className="px-3 text-[13px] text-ink">
                        {ins[0] ?? "—"} – {outs.at(-1) ?? (d.inProgress ? "now" : "—")}
                      </td>
                      <td className="px-3 text-[13px] text-ink">{d.worked.toFixed(1)} h</td>
                      <td className="px-3 text-[13px] text-ink">{d.breakMin ? `${Math.round(d.breakMin)} min` : "—"}</td>
                      <td className="px-3 text-subtle">{evidence}</td>
                      <td className="px-4">
                        <Badge tone={status[1]}>{status[0]}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-4 py-3 text-[11px] text-subtle">
          {days.length} day{days.length === 1 ? "" : "s"} · Hours are less unpaid breaks · Australia/Sydney
        </div>
      </Card>
      <Card className="mt-4 p-5">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
          <CircleHelp className="size-4" /> Need a correction?
        </p>
        <p className="mt-1.5 text-xs text-subtle">Contact your manager. You can see your punch evidence here, but only your manager can change hours, and every change is recorded with a reason.</p>
      </Card>
    </>
  );
}
