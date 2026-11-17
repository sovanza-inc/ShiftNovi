import { and, asc, eq, gte, isNull, lt } from "drizzle-orm";
import { CircleHelp, Users } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { punches, shifts, sites, tenants } from "@/db/schema";
import { myEmployee } from "@/lib/employee";
import { DEFAULT_TZ, fmtTime, zonedToUtc } from "@/lib/format";
import { leaveBetween } from "@/lib/leave";
import { addDays, mondayOf, ymdIn } from "@/lib/roster";
import { requireRole } from "@/lib/session";
import { timesheetRules } from "@/lib/settings";
import { calcTimesheet } from "@/lib/timesheet-calc";

export const metadata = { title: "My roster" };

const dayLabel = (ymd: string) => new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));
const range = (a: string, b: string) => {
  const f = (y: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-AU", { ...o, timeZone: "UTC" }).format(new Date(`${y}T12:00:00Z`));
  return `${f(a, { day: "numeric" })}–${f(b, { day: "numeric", month: "long", year: "numeric" })}`;
};

/** Figma EW4: the employee's published week with worked, today, leave and day-off states. */
export default async function MyRosterPage({ searchParams }: PageProps<"/me/roster">) {
  const { user, active } = await requireRole("employee");
  const sp = await searchParams;
  const today = ymdIn(new Date());
  const next = sp.week === "next";
  const week = addDays(mondayOf(today), next ? 7 : 0);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const from = zonedToUtc(`${week} 00:00:00`, DEFAULT_TZ)!;
  const to = zonedToUtc(`${addDays(week, 7)} 00:00:00`, DEFAULT_TZ)!;

  const data = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return null;
    const [mine, siteRows, myPunches, leave, open, [tenant]] = await sequential([
      tx
        .select()
        .from(shifts)
        .where(and(eq(shifts.employeeId, me.e.id), eq(shifts.status, "published"), gte(shifts.startsAt, from), lt(shifts.startsAt, to)))
        .orderBy(asc(shifts.startsAt)),
      tx.select({ id: sites.id, name: sites.name }).from(sites),
      tx
        .select({ id: punches.id, punchedAt: punches.punchedAt, type: punches.type, verifyMode: punches.verifyMode, source: punches.source, withinGeofence: punches.withinGeofence, reviewedAt: punches.reviewedAt, voidedAt: punches.voidedAt })
        .from(punches)
        .where(and(eq(punches.employeeId, me.e.id), gte(punches.punchedAt, from), lt(punches.punchedAt, to), isNull(punches.voidedAt))),
      leaveBetween(tx, week, days[6], { employeeId: me.e.id }),
      tx
        .select({ id: shifts.id })
        .from(shifts)
        .where(and(isNull(shifts.employeeId), eq(shifts.status, "published"), gte(shifts.startsAt, new Date()), me.e.siteId ? eq(shifts.siteId, me.e.siteId) : undefined)),
      tx.select({ timesheetRules: tenants.timesheetRules }).from(tenants).where(eq(tenants.id, active.tenantId)),
    ]);
    return { me, mine, siteName: new Map(siteRows.map((s) => [s.id, s.name])), // Same hours rules as timesheets, so both pages agree.
      worked: calcTimesheet({ punches: myPunches, shifts: mine, today, tz: DEFAULT_TZ, rules: timesheetRules(tenant?.timesheetRules) }).days, leave, openCount: open.length };
  });
  if (!data) {
    return (
      <Card>
        <EmptyState icon={<Users className="size-5" />} title="Your employee profile isn't linked yet" detail="Ask your manager to link your login to your employee record." />
      </Card>
    );
  }

  const tab = (label: string, href: string, on: boolean) => (
    <Link href={href} className={cn("rounded-md border px-3 py-1.5", on ? "border-pale bg-pale font-medium text-navy" : "border-line bg-white text-ink hover:bg-canvas")}>
      {label}
    </Link>
  );

  return (
    <>
      <PageHeader title="My roster" meta={`Published shifts · ${range(days[0], days[6])}`} />
      <nav className="mb-4 flex flex-wrap gap-2 text-xs">
        {tab("This week", "/me/roster", !next)}
        {tab("Next week", "/me/roster?week=next", next)}
        {tab(`Open shifts${data.openCount ? ` ${data.openCount}` : ""}`, "/me/open-shifts", false)}
      </nav>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead>
              <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                <th className="h-10 px-4 font-medium">Date</th>
                <th className="px-3 font-medium">Shift</th>
                <th className="px-3 font-medium">Site / team</th>
                <th className="px-3 font-medium">Break</th>
                <th className="px-3 font-medium">Status</th>
                <th className="px-4 font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => {
                const shift = data.mine.filter((s) => ymdIn(s.startsAt) === d);
                const away = data.leave.find((l) => l.startDate <= d && l.endDate >= d);
                const hours = data.worked.find((x) => x.ymd === d)?.worked ?? 0;
                const status: [string, "info" | "success" | "warning" | "neutral"] =
                  away && away.status === "approved" && !away.partDay
                    ? [away.type, "warning"]
                    : !shift.length
                      ? ["Not rostered", "neutral"]
                      : d < today
                        ? [hours ? `Worked ${hours.toFixed(1)} h` : "No punches", hours ? "success" : "warning"]
                        : d === today
                          ? ["Today", "info"]
                          : ["Published", "info"];
                return (
                  <tr key={d} className={cn("border-b border-line-soft", d === today && "bg-pale/40")}>
                    <td className="h-12 px-4 text-[13px] font-medium text-ink">{dayLabel(d)}</td>
                    <td className="px-3 text-[13px] text-ink">{shift.length ? shift.map((s) => `${fmtTime(s.startsAt)}–${fmtTime(s.endsAt)}`).join(", ") : away?.status === "approved" ? "On leave" : "Day off"}</td>
                    <td className="px-3 text-[13px] text-ink">{shift.length ? [data.siteName.get(shift[0].siteId), data.me.team].filter(Boolean).join(" · ") : "—"}</td>
                    <td className="px-3 text-[13px] text-ink">{shift.length ? `${shift[0].breakMinutes} min` : "—"}</td>
                    <td className="px-3">
                      <Badge tone={status[1]}>{status[0]}</Badge>
                      {away?.status === "pending" && (
                        <Badge tone="neutral" className="ml-1.5">
                          Leave pending
                        </Badge>
                      )}
                    </td>
                    <td className="px-4">
                      {d === today && shift.length ? (
                        <Link href="/me/clock" className={cn(buttonClass.primary, "h-8 text-xs")}>
                          Clock in
                        </Link>
                      ) : !shift.length && !away && d >= today ? (
                        <Link href="/me/open-shifts" className={cn(buttonClass.secondary, "h-8 text-xs")}>
                          Open shifts
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 text-[11px] text-subtle">{data.mine.length} shift{data.mine.length === 1 ? "" : "s"} this week · Australia/Sydney</div>
      </Card>
      <Card className="mt-4 p-5">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
          <CircleHelp className="size-4" /> Changes are managed by your manager
        </p>
        <p className="mt-1.5 text-xs text-subtle">Talk to your manager about shift changes. Published updates appear here. Shift swaps aren’t available yet.</p>
      </Card>
    </>
  );
}
