import { and, asc, eq, gte, isNull, lt } from "drizzle-orm";
import { ArrowRight, Bell, CalendarDays, ChartNoAxesCombined, Clock3, MapPin, Users } from "lucide-react";
import Link from "next/link";
import { buttonClass, Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { employees, punches, shifts, sites, teams, tenants } from "@/db/schema";
import { DEFAULT_TZ, fmtTime } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { pairPunches, payPeriodAt } from "@/lib/workforce";

export const metadata = { title: "Home" };

const DAY = 86400_000;
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_TZ }).format(d);
const fmtDay = (d: Date, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-AU", { timeZone: DEFAULT_TZ, ...opts }).format(d);

function greeting(now: Date) {
  const h = Number(fmtDay(now, { hour: "numeric", hour12: false }));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** Figma EW1: next shift, this pay period, the week ahead and anything needing attention. */
export default async function EmployeeHome() {
  const { user, active } = await requireRole("employee");
  const now = new Date();

  const data = await withTenant(active.tenantId, async (tx) => {
    const [me] = await tx
      .select({ e: employees, site: sites.name, team: teams.name })
      .from(employees)
      .leftJoin(sites, eq(sites.id, employees.siteId))
      .leftJoin(teams, eq(teams.id, employees.teamId))
      .where(eq(employees.userId, user.id))
      .limit(1);
    if (!me) return null;
    const [[tenant], siteRows] = await sequential([tx.select().from(tenants).where(eq(tenants.id, active.tenantId)), tx.select({ id: sites.id, name: sites.name }).from(sites)]);
    const period = payPeriodAt(tenant.payPeriodStart, tenant.payPeriodDays, now);
    const [mine, myPunches, open] = await sequential([
      tx
        .select()
        .from(shifts)
        .where(and(eq(shifts.employeeId, me.e.id), eq(shifts.status, "published"), gte(shifts.startsAt, period.start), lt(shifts.startsAt, new Date(now.getTime() + 21 * DAY))))
        .orderBy(asc(shifts.startsAt)),
      tx.select().from(punches).where(and(eq(punches.employeeId, me.e.id), gte(punches.punchedAt, period.start), isNull(punches.voidedAt))),
      tx.select({ id: shifts.id, siteId: shifts.siteId }).from(shifts).where(and(isNull(shifts.employeeId), eq(shifts.status, "published"), gte(shifts.startsAt, now))),
    ]);
    return { me, period, mine, myPunches, open, siteName: new Map(siteRows.map((s) => [s.id, s.name])) };
  });

  if (!data) {
    return (
      <Card>
        <EmptyState icon={<Users className="size-5" />} title="Your employee profile isn't linked yet" detail="Ask your manager to link your login to your employee record." />
      </Card>
    );
  }

  const { me, period, mine, myPunches, open, siteName } = data;
  const today = ymd(now);
  const next = mine.find((s) => s.endsAt > now);
  const worked = pairPunches(myPunches, DEFAULT_TZ).reduce(
    (n, i) => n + (i.end ? (i.end.getTime() - i.start.getTime()) / 3600_000 : i.day === today ? (now.getTime() - i.start.getTime()) / 3600_000 : 0),
    0,
  );
  const inPeriod = mine.filter((s) => s.startsAt < period.end);
  const workedDays = new Set(myPunches.filter((p) => p.type === "in").map((p) => ymd(p.punchedAt)));
  const shiftsWorked = inPeriod.filter((s) => workedDays.has(ymd(s.startsAt))).length;
  const pct = inPeriod.length ? Math.round((shiftsWorked / inPeriod.length) * 100) : 0;

  // This week, Monday to Sunday (dates at noon UTC so they format to the right calendar day).
  const monday = new Date(Date.parse(`${today}T12:00:00Z`) - ((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7) * DAY);
  const week = Array.from({ length: 7 }, (_, i) => new Date(monday.getTime() + i * DAY));
  const weekYmd = week.map((d) => d.toISOString().slice(0, 10));
  const upcoming = mine.filter((s) => s.endsAt > now && weekYmd.includes(ymd(s.startsAt)));
  const nextWeekStart = new Date(monday.getTime() + 7 * DAY).toISOString().slice(0, 10);
  const nextWeek = mine.filter((s) => ymd(s.startsAt) >= nextWeekStart);
  const hours = (s: (typeof mine)[number]) => (s.endsAt.getTime() - s.startsAt.getTime()) / 3600_000 - s.breakMinutes / 60;

  return (
    <>
      <PageHeader
        title={`${greeting(now)}, ${user.name.split(" ")[0]}`}
        meta={<span>{fmtDay(now, { weekday: "long", day: "numeric", month: "long" })} · Your workday, in one place.</span>}
        actions={
          <Link href="/me/roster" className={buttonClass.secondary}>
            View roster
          </Link>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="rounded-card bg-navy p-6 text-white shadow-[0_8px_24px_rgba(9,45,114,0.18)]">
          {next ? (
            <>
              <div className="flex items-center text-[11px] font-medium tracking-[1px] text-white/70 uppercase">
                Your next shift
                <span className="flex-1" />
                {ymd(next.startsAt) === today && (
                  <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-white px-2 text-[11px] font-medium tracking-normal text-navy normal-case">
                    <span className="size-1.5 rounded-full bg-primary" /> Today
                  </span>
                )}
              </div>
              <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
                <p className="text-[42px] leading-[48px] font-semibold tracking-tight">
                  {fmtTime(next.startsAt)} — {fmtTime(next.endsAt)}
                </p>
                <p className="text-right text-xs leading-5 text-white/70">
                  {fmtDay(next.startsAt, { weekday: "short" }).toUpperCase()}
                  <span className="block text-sm font-medium text-white">{fmtDay(next.startsAt, { day: "numeric", month: "long" })}</span>
                </p>
              </div>
              <p className="mt-5 flex items-center gap-2 text-sm">
                <MapPin className="size-5 text-sky" strokeWidth={1.75} />
                <b className="font-semibold">{siteName.get(next.siteId)}</b>
                <span className="text-white/70">
                  {me.team ? ` · ${me.team}` : ""} · {next.role ?? me.e.jobTitle}
                </span>
              </p>
              <p className="mt-3 flex items-center gap-2 text-xs text-white/75">
                <Clock3 className="size-5" strokeWidth={1.75} /> {hours(next).toFixed(1).replace(/\.0$/, "")} h paid · {next.breakMinutes} min unpaid break
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link href="/me/clock" className="inline-flex h-10 items-center rounded-md bg-primary px-8 text-[13px] font-medium text-white hover:bg-primary-hover">
                  Clock in
                </Link>
                <Link href="/me/roster" className="inline-flex h-10 items-center rounded-md bg-white px-6 text-[13px] font-medium text-navy hover:bg-white/90">
                  View roster
                </Link>
                <span className="flex-1" />
                <span className="text-[11px] text-white/60">Australia/Sydney</span>
              </div>
            </>
          ) : (
            <div className="py-6">
              <p className="text-[11px] font-medium tracking-[1px] text-white/70 uppercase">Your next shift</p>
              <p className="mt-3 text-2xl font-semibold">No upcoming shifts</p>
              <p className="mt-1 text-sm text-white/70">When your manager publishes the roster, your shifts appear here.</p>
            </div>
          )}
        </div>

        <Card className="flex flex-col p-5">
          <div className="flex items-center text-[15px] font-semibold">
            This pay period
            <span className="flex-1" />
            <ChartNoAxesCombined className="size-5 text-subtle" strokeWidth={1.75} />
          </div>
          <p className="mt-1 text-[11px] text-subtle">{period.label}</p>
          <p className="mt-4 text-[34px] leading-10 font-semibold text-navy">
            {worked.toFixed(1)} <span className="text-sm font-normal text-subtle">hours</span>
          </p>
          <div className="mt-3 h-1 rounded-full bg-[#eaf0f5]">
            <div className="h-1 rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 flex text-[11px] text-subtle">
            {shiftsWorked} of {inPeriod.length} shifts worked
            <span className="flex-1" />
            <b className="font-medium text-navy">{pct}%</b>
          </p>
          <div className="mt-4 flex items-center gap-3 border-t border-line-soft pt-4">
            <span className="flex size-8 items-center justify-center rounded-md bg-canvas text-subtle">
              <CalendarDays className="size-4" strokeWidth={1.75} />
            </span>
            <span className="text-xs">
              <span className="block font-medium text-ink">Leave balances</span>
              <span className="text-[11px] text-subtle">Shown here once payroll is connected</span>
            </span>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center text-[15px] font-semibold">
            Your upcoming shifts
            <span className="flex-1" />
            <span className="text-[11px] font-normal text-subtle">
              {fmtDay(week[0], { day: "numeric" })}–{fmtDay(week[6], { day: "numeric", month: "long" })}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-7 gap-1 border-b border-line-soft pb-4 text-center">
            {week.map((d, i) => {
              const isToday = weekYmd[i] === today;
              const has = mine.some((s) => ymd(s.startsAt) === weekYmd[i]);
              return (
                <div key={i} className={cn("flex flex-col items-center rounded-lg py-2", isToday && "bg-navy text-white")}>
                  <span className={cn("text-[11px]", isToday ? "text-white/80" : "text-subtle")}>{fmtDay(d, { weekday: "short" })}</span>
                  <span className="text-lg font-semibold">{fmtDay(d, { day: "numeric" })}</span>
                  <span className={cn("mt-1 size-1 rounded-full", has ? (isToday ? "bg-sky" : "bg-primary") : "bg-transparent")} />
                </div>
              );
            })}
          </div>
          {upcoming.length === 0 ? (
            <p className="py-8 text-center text-xs text-subtle">No more shifts this week.</p>
          ) : (
            <ul>
              {upcoming.slice(0, 3).map((s) => (
                <li key={s.id} className="flex items-center gap-3 border-b border-line-soft py-4 last:border-0">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-pale text-primary">
                    <CalendarDays className="size-5" strokeWidth={1.75} />
                  </span>
                  <span className="flex-1">
                    <span className="block text-[13px] font-medium text-ink">
                      {fmtDay(s.startsAt, { weekday: "short", day: "numeric", month: "short" })} · {siteName.get(s.siteId)}
                    </span>
                    <span className="text-[11px] text-subtle">
                      {me.team ?? "No team"} · {s.role ?? me.e.jobTitle}
                    </span>
                  </span>
                  <span className="text-right text-[13px] font-medium text-ink">
                    {fmtTime(s.startsAt)} – {fmtTime(s.endsAt)}
                    <span className="block text-[11px] font-normal text-success">Published</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="flex flex-col p-5">
          <p className="text-[15px] font-semibold">Needs your attention</p>
          <div className="mt-4 flex items-start gap-3">
            <span className="flex size-9 items-center justify-center rounded-lg bg-pale text-primary">
              <Users className="size-5" strokeWidth={1.75} />
            </span>
            <span className="text-xs">
              <span className="block text-[13px] font-medium text-ink">
                {open.length ? `${open.length} open shift${open.length === 1 ? "" : "s"} available` : "No open shifts right now"}
              </span>
              <span className="text-subtle">{open.length ? [...new Set(open.map((o) => siteName.get(o.siteId)))].join(" and ") : "We'll let you know when one comes up."}</span>
            </span>
          </div>
          {open.length > 0 && (
            <Link href="/me/open-shifts" className={cn(buttonClass.link, "mt-4 ml-12")}>
              Browse shifts <ArrowRight className="size-4" />
            </Link>
          )}
          <span className="flex-1" />
          <p className="mt-6 border-t border-line-soft pt-4 text-[11px] text-subtle">Starter forms and site inductions appear here when your employer assigns them.</p>
        </Card>
      </div>

      {nextWeek.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-lg bg-pale px-5 py-3 text-xs">
          <Bell className="size-5 text-navy" strokeWidth={1.75} />
          <b className="font-semibold text-navy">Next week&apos;s roster is published</b>
          <span className="text-subtle">
            You have {nextWeek.length} shift{nextWeek.length === 1 ? "" : "s"} coming up.
          </span>
          <span className="flex-1" />
          <Link href="/me/roster" className={buttonClass.link}>
            View roster <ArrowRight className="size-4" />
          </Link>
        </div>
      )}
    </>
  );
}
