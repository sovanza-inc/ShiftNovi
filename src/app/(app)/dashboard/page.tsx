import { CalendarDays, Clock3, Cpu, Download, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";
import { buttonClass, Dot, PageHeader } from "@/components/ui";
import { fmtAgo } from "@/lib/format";
import { withTenant } from "@/db";
import { requireRole } from "@/lib/auth/session";
import { loadSetupGuide } from "@/lib/setup-guide";
import { SetupGuide } from "./setup-guide";
import { getOverview } from "@/lib/attendance/workforce";
import { fmtHours, fmtMoney, InsightsCard, KpiCard, LabourChart, type Metric, SitesCard, TerminalAlert, TodayShifts } from "./widgets";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const { active, user } = await requireRole("manager");
  const sp = await searchParams;
  // Admins see the Set Up Guide until every step is done or skipped and they close it.
  const guide = active.role === "admin" ? await withTenant(active.tenantId, (tx) => loadSetupGuide(tx, active.tenantId)) : null;
  const showGuide = guide && !guide.dismissed;
  const orgStep = guide?.steps[0];
  const siteId = typeof sp.site === "string" && /^[0-9a-f-]{36}$/.test(sp.site) ? sp.site : undefined;
  const metric: Metric = sp.metric === "cost" || sp.metric === "overtime" ? sp.metric : "hours";
  const page = Number(sp.page) || 1;
  const o = await getOverview(active.tenantId, siteId);

  const query = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ ...(siteId ? { site: siteId } : {}), ...(metric !== "hours" ? { metric } : {}), ...extra });
    return `/dashboard${p.size ? `?${p}` : ""}`;
  };
  const offline = o.terminals.filter((t) => t.health === "offline" && (!siteId || t.siteId === siteId));
  const online = o.terminals.filter((t) => t.health === "online").length;
  const lastSeen =
    o.terminals
      .map((t) => t.lastSeenAt)
      .filter(Boolean)
      .sort((a, b) => b!.getTime() - a!.getTime())[0] ?? null;
  const onPace = o.trendPct === null || o.trendPct <= 5;
  const newToday = o.newExceptionsToday;

  return (
    <>
      {showGuide && <SetupGuide guide={guide} firstName={user.name.split(" ")[0]} open={sp.setup === "org" || (orgStep && !orgStep.done) ? "org" : null} />}
      <PageHeader
        title="Workforce overview"
        meta={
          <>
            <span>Pay period {o.period.label.replace(/ \d{4}$/, "")}</span>
            <Dot />
            <span>{o.period.daysLeft === 0 ? "Ends today" : `Ends in ${o.period.daysLeft} day${o.period.daysLeft === 1 ? "" : "s"}`}</span>
            <Dot />
            <span className="flex items-center gap-1.5">
              <span className="size-1 rounded-full bg-success" /> Updated just now
            </span>
          </>
        }
        actions={
          <>
            <Link href="/reports" className={buttonClass.secondary}>
              <Download className="size-5" strokeWidth={1.75} /> Export
            </Link>
            <Link href="/roster" className={buttonClass.primary}>
              <CalendarDays className="size-5" strokeWidth={1.75} /> Open roster
            </Link>
          </>
        }
      />

      {offline.map((t) => (
        <TerminalAlert key={t.id} name={t.name} since={t.lastSeenAt} href={active.role === "admin" ? `/devices/${t.id}` : "/exceptions"} />
      ))}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[344fr_240fr_240fr_240fr] xl:gap-8">
        <KpiCard
          href="/timesheets"
          label="Hours vs budget"
          icon={Clock3}
          value={fmtHours(o.hours)}
          suffix={`/ ${fmtHours(o.budgetHours)} h`}
          right={fmtMoney(o.cost)}
          pill={o.trendPct === null ? undefined : { tone: onPace ? "success" : "warning", text: `${o.trendPct >= 0 ? "▲" : "▼"} ${Math.abs(o.trendPct).toFixed(1)}%` }}
          context={o.trendPct === null ? "First pay period" : "vs last period"}
          contextRight={`of ${fmtMoney(o.budgetCost)}`}
        />
        <KpiCard
          href="/exceptions"
          label="Open exceptions"
          icon={TriangleAlert}
          valueTone="ink"
          value={o.exceptions.length}
          pill={{ tone: newToday ? "warning" : "success", text: newToday ? `▲ ${newToday}` : "None new" }}
          context={newToday ? "new today" : "today"}
        />
        <KpiCard
          href={active.role === "admin" ? "/devices" : "/exceptions"}
          label="Terminals online"
          icon={Cpu}
          value={online}
          suffix={`/ ${o.terminals.length}`}
          pill={offline.length ? { tone: "danger", text: `${offline.length} offline` } : { tone: "success", text: "All online" }}
          context={`last check-in ${fmtAgo(lastSeen)}`}
        />
        <KpiCard
          href="/attendance"
          label="On shift now"
          icon={Users}
          value={o.onShift}
          suffix={`/ ${o.todayShifts.length}`}
          pill={{ tone: "success", text: "Live" }}
          context={`${o.notStarted} not started`}
        />
      </div>

      <div className="mt-8 grid gap-8 xl:grid-cols-[minmax(0,744fr)_minmax(0,384fr)]">
        <LabourChart o={o} metric={metric} baseHref={query({})} />
        <InsightsCard insights={o.insights} />
      </div>

      <div className="mt-8 grid gap-8 xl:grid-cols-[minmax(0,744fr)_minmax(0,384fr)]">
        <TodayShifts o={o} page={page} pageHref={(p) => query(p > 1 ? { page: String(p) } : {})} />
        <SitesCard o={o} />
      </div>
    </>
  );
}
