import "server-only";
import { and, asc, eq, gte, isNull, lt } from "drizzle-orm";
import { cache } from "react";
import { sequential, type Tx, withTenant } from "@/db";
import { devices, employees, leaveRequests, punches, shifts, sites, tenants } from "@/db/schema";
import { deviceHealth } from "./devices";
import { DEFAULT_TZ, zonedToUtc } from "./format";

const DAY = 86400_000;
const LATE_GRACE_MIN = 5;

export type PayPeriod = { start: Date; end: Date; startYmd: string; days: number; label: string; daysLeft: number };

function ymdIn(d: Date, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);
}
function addDaysYmd(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const dayLabel = (ymd: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));

/** The pay period containing `now`: fixed-length periods repeating from the tenant's anchor date. */
export function payPeriodAt(anchor: string, days: number, now = new Date(), tz = DEFAULT_TZ): PayPeriod {
  const today = ymdIn(now, tz);
  const offset = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${anchor}T00:00:00Z`)) / DAY);
  const startYmd = addDaysYmd(anchor, Math.floor(offset / days) * days);
  const endYmd = addDaysYmd(startYmd, days);
  return {
    start: zonedToUtc(`${startYmd} 00:00:00`, tz)!,
    end: zonedToUtc(`${endYmd} 00:00:00`, tz)!,
    startYmd,
    days,
    label: `${dayLabel(startYmd)} – ${dayLabel(addDaysYmd(endYmd, -1))} ${addDaysYmd(endYmd, -1).slice(0, 4)}`,
    daysLeft: Math.max(0, Math.round((Date.parse(`${endYmd}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY) - 1),
  };
}

type PunchRow = { id: string; employeeId: string | null; siteId: string | null; punchedAt: Date; type: string; verifyMode: string | null; source: string; withinGeofence: boolean | null; devicePin: string | null; reviewedAt?: Date | null };
export type Interval = { employeeId: string; siteId: string | null; start: Date; end: Date | null; day: string };

/** Pair clock-ins with the next clock-out per employee. An unmatched in is still open (on shift or forgotten). */
export function pairPunches(rows: PunchRow[], tz: string): Interval[] {
  const byEmp = new Map<string, PunchRow[]>();
  for (const r of rows) if (r.employeeId) (byEmp.get(r.employeeId) ?? byEmp.set(r.employeeId, []).get(r.employeeId)!).push(r);
  const out: Interval[] = [];
  for (const [employeeId, list] of byEmp) {
    list.sort((a, b) => a.punchedAt.getTime() - b.punchedAt.getTime());
    let open: PunchRow | null = null;
    for (const p of list) {
      if (p.type === "in" || p.type === "ot_in") {
        if (open) out.push({ employeeId, siteId: open.siteId, start: open.punchedAt, end: null, day: ymdIn(open.punchedAt, tz) });
        open = p;
      } else if ((p.type === "out" || p.type === "ot_out") && open) {
        out.push({ employeeId, siteId: open.siteId, start: open.punchedAt, end: p.punchedAt, day: ymdIn(open.punchedAt, tz) });
        open = null;
      }
    }
    if (open) out.push({ employeeId, siteId: open.siteId, start: open.punchedAt, end: null, day: ymdIn(open.punchedAt, tz) });
  }
  return out;
}

const hoursOf = (i: Interval, now: Date, today: string) => {
  const end = i.end ?? (i.day === today ? now : null); // forgotten clock-outs count nothing until fixed
  return end ? Math.max(0, (end.getTime() - i.start.getTime()) / 3600_000) : 0;
};

export type ExceptionItem = {
  kind: "missing_out" | "weak_verification" | "unmapped" | "outside_site" | "terminal_offline";
  title: string;
  detail: string;
  employeeId?: string;
  at: Date;
};

export type Insight = { icon: "chart" | "shield" | "clock"; title: string; detail: string };

/** Everything the manager dashboard shows, computed from punches, shifts and site budgets. */
export async function workforceOverview(tx: Tx, tenantId: string, opts: { siteId?: string; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId));
  const tz = DEFAULT_TZ;
  const period = payPeriodAt(tenant.payPeriodStart, tenant.payPeriodDays, now, tz);
  const prevStart = new Date(period.start.getTime() - tenant.payPeriodDays * DAY);
  const today = ymdIn(now, tz);
  const siteFilter = opts.siteId ? eq(punches.siteId, opts.siteId) : undefined;

  const [siteRows, staff, punchRows, shiftRows, deviceRows, pendingLeave] = await sequential([
    tx.select().from(sites).orderBy(asc(sites.name)),
    tx.select().from(employees),
    tx
      .select({ id: punches.id, employeeId: punches.employeeId, siteId: punches.siteId, punchedAt: punches.punchedAt, type: punches.type, verifyMode: punches.verifyMode, source: punches.source, withinGeofence: punches.withinGeofence, devicePin: punches.devicePin, reviewedAt: punches.reviewedAt })
      .from(punches)
      .where(and(gte(punches.punchedAt, prevStart), isNull(punches.voidedAt), siteFilter)),
    tx
      .select()
      .from(shifts)
      .where(and(gte(shifts.startsAt, prevStart), lt(shifts.startsAt, period.end), eq(shifts.status, "published"), opts.siteId ? eq(shifts.siteId, opts.siteId) : undefined)),
    tx.select({ id: devices.id, name: devices.name, status: devices.status, lastSeenAt: devices.lastSeenAt, siteId: devices.siteId }).from(devices),
    tx.select({ id: leaveRequests.id }).from(leaveRequests).where(eq(leaveRequests.status, "pending")),
  ]);

  const staffById = new Map(staff.map((e) => [e.id, e]));
  const rate = (employeeId: string) => Number(staffById.get(employeeId)?.hourlyRate ?? 0);
  const intervals = pairPunches(punchRows, tz);
  const inPeriod = (i: Interval) => i.start >= period.start && i.start < period.end;
  const inPrev = (i: Interval) => i.start >= prevStart && i.start < period.start;

  // Hours and cost: this period vs the previous one.
  let hours = 0, cost = 0, prevHours = 0;
  for (const i of intervals) {
    const h = hoursOf(i, now, today);
    if (inPeriod(i)) {
      hours += h;
      cost += h * rate(i.employeeId);
    } else if (inPrev(i)) prevHours += h;
  }
  // Compare like with like: the same number of elapsed days in the previous period.
  const elapsed = Math.min(period.days, Math.floor((now.getTime() - period.start.getTime()) / DAY) + 1);
  const prevCut = new Date(prevStart.getTime() + (now.getTime() - period.start.getTime()));
  const prevToDate = intervals.filter((i) => inPrev(i) && i.start < prevCut).reduce((n, i) => n + hoursOf(i, now, today), 0);
  const trendPct = prevToDate ? ((hours - prevToDate) / prevToDate) * 100 : null;

  const visibleSites = opts.siteId ? siteRows.filter((s) => s.id === opts.siteId) : siteRows;
  const avgRate = staff.length ? staff.reduce((n, e) => n + Number(e.hourlyRate ?? 0), 0) / staff.length : 0;
  const perSite = visibleSites.map((s) => {
    const list = intervals.filter((i) => inPeriod(i) && i.siteId === s.id);
    const h = list.reduce((n, i) => n + hoursOf(i, now, today), 0);
    const c = list.reduce((n, i) => n + hoursOf(i, now, today) * rate(i.employeeId), 0);
    // Projected to the end of the period at the current pace.
    const projected = elapsed ? (h / elapsed) * period.days : h;
    return { id: s.id, name: s.name, hours: h, cost: c, budget: s.budgetHours ?? 0, projected };
  });
  const budgetHours = perSite.reduce((n, s) => n + s.budget, 0);
  const budgetCost = budgetHours * avgRate;

  // Daily series for the chart: worked vs rostered hours per day of the period.
  const series = Array.from({ length: period.days }, (_, d) => {
    const ymd = addDaysYmd(period.startYmd, d);
    const worked = intervals.filter((i) => i.day === ymd && inPeriod(i));
    const rostered = shiftRows.filter((s) => ymdIn(s.startsAt, tz) === ymd && s.employeeId);
    const actual = worked.reduce((n, i) => n + hoursOf(i, now, today), 0);
    const planned = rostered.reduce((n, s) => n + (s.endsAt.getTime() - s.startsAt.getTime()) / 3600_000 - s.breakMinutes / 60, 0);
    const shiftLen = new Map(rostered.map((s) => [s.employeeId!, (s.endsAt.getTime() - s.startsAt.getTime()) / 3600_000]));
    const overtime = worked.reduce((n, i) => n + Math.max(0, hoursOf(i, now, today) - (shiftLen.get(i.employeeId) ?? 8)), 0);
    return {
      ymd,
      label: dayLabel(ymd),
      future: ymd > today,
      actual,
      planned,
      cost: worked.reduce((n, i) => n + hoursOf(i, now, today) * rate(i.employeeId), 0),
      plannedCost: rostered.reduce((n, s) => n + ((s.endsAt.getTime() - s.startsAt.getTime()) / 3600_000 - s.breakMinutes / 60) * rate(s.employeeId!), 0),
      overtime,
    };
  });
  const plannedToDate = series.filter((d) => !d.future).reduce((n, d) => n + d.planned, 0);

  // Today: rostered shifts with their first clock-in.
  const name = (id: string) => {
    const e = staffById.get(id);
    return e ? `${e.firstName} ${e.lastName}` : "Unknown";
  };
  const todayShifts = shiftRows
    .filter((s) => s.employeeId && ymdIn(s.startsAt, tz) === today)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map((s) => {
      const e = staffById.get(s.employeeId!)!;
      const first = punchRows
        .filter((p) => p.employeeId === s.employeeId && p.type === "in" && ymdIn(p.punchedAt, tz) === today)
        .sort((a, b) => a.punchedAt.getTime() - b.punchedAt.getTime())[0];
      const out = punchRows.find((p) => p.employeeId === s.employeeId && p.type === "out" && ymdIn(p.punchedAt, tz) === today);
      const late = first ? first.punchedAt.getTime() > s.startsAt.getTime() + LATE_GRACE_MIN * 60000 : false;
      const status = out ? "finished" : first ? (late ? "late" : "on_shift") : now > s.startsAt ? "late" : "not_started";
      return {
        id: s.id,
        employee: e,
        site: siteRows.find((x) => x.id === s.siteId)?.name ?? "—",
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        clockedInAt: first?.punchedAt ?? null,
        verifyMode: first?.verifyMode ?? null,
        source: first?.source ?? null,
        late,
        status: status as "finished" | "late" | "on_shift" | "not_started",
      };
    });

  // Exceptions a manager must review before approving hours (T1).
  const exceptions: ExceptionItem[] = [];
  for (const i of intervals) {
    if (!i.end && i.day < today && i.start >= prevStart)
      exceptions.push({ kind: "missing_out", title: "Missing clock-out", detail: `${name(i.employeeId)} clocked in ${dayLabel(i.day)} and never clocked out.`, employeeId: i.employeeId, at: i.start });
  }
  const weekAgo = new Date(now.getTime() - 7 * DAY);
  const weakByEmp = new Map<string, number>();
  for (const p of punchRows) {
    if (p.punchedAt < weekAgo) continue;
    if (p.employeeId && !p.reviewedAt && (p.verifyMode === "card" || p.verifyMode === "password")) weakByEmp.set(p.employeeId, (weakByEmp.get(p.employeeId) ?? 0) + 1);
    if (!p.employeeId && p.devicePin) exceptions.push({ kind: "unmapped", title: "Unmapped terminal user", detail: `PIN ${p.devicePin} punched but isn't linked to an employee.`, at: p.punchedAt });
    if ((p.source === "mobile" || p.source === "web") && p.withinGeofence === false && !p.reviewedAt) exceptions.push({ kind: "outside_site", title: "Clock-in outside site", detail: `${name(p.employeeId!)} clocked in away from the site boundary.`, employeeId: p.employeeId!, at: p.punchedAt });
  }
  for (const [employeeId, n] of weakByEmp)
    if (n >= 2) exceptions.push({ kind: "weak_verification", title: `Weak verification · ${name(employeeId)}`, detail: `Card or password used ${n}× this week instead of face or fingerprint.`, employeeId, at: now });
  for (const d of deviceRows)
    if (deviceHealth(d.status, d.lastSeenAt) === "offline") exceptions.push({ kind: "terminal_offline", title: `${d.name} offline`, detail: "Punches stay on the terminal and upload when it reconnects.", at: d.lastSeenAt ?? now });
  const startOfToday = zonedToUtc(`${today} 00:00:00`, tz)!;
  const newToday = exceptions.filter((x) => x.at >= startOfToday && x.kind !== "weak_verification").length;

  // Insights (anomaly alerts): the most important patterns, in plain English.
  const insights: Insight[] = [];
  const over = perSite.filter((s) => s.budget && s.projected > s.budget).sort((a, b) => b.projected / b.budget - a.projected / a.budget)[0];
  if (over) insights.push({ icon: "chart", title: `${over.name} is tracking ${Math.round((over.projected / over.budget - 1) * 100)}% over budget`, detail: `${Math.round(over.hours)} of ${over.budget} h used with ${period.daysLeft} days left in the pay period.` });
  const weakest = [...weakByEmp.entries()].sort((a, b) => b[1] - a[1])[0];
  if (weakest && weakest[1] >= 2) insights.push({ icon: "shield", title: `Weak verification · ${name(weakest[0])}`, detail: `Card or password used ${weakest[1]}× this week instead of face.` });
  const lateByEmp = new Map<string, number>();
  for (const s of shiftRows) {
    if (!s.employeeId || s.startsAt < weekAgo || s.startsAt > now) continue;
    const first = punchRows.find((p) => p.employeeId === s.employeeId && p.type === "in" && Math.abs(p.punchedAt.getTime() - s.startsAt.getTime()) < 4 * 3600_000);
    if (first && first.punchedAt.getTime() > s.startsAt.getTime() + LATE_GRACE_MIN * 60000) lateByEmp.set(s.employeeId, (lateByEmp.get(s.employeeId) ?? 0) + 1);
  }
  const latest = [...lateByEmp.entries()].sort((a, b) => b[1] - a[1])[0];
  if (latest && latest[1] >= 2) {
    const e = staffById.get(latest[0])!;
    insights.push({ icon: "clock", title: `${latest[1]} late arrivals this week`, detail: `${name(latest[0])} · ${siteRows.find((s) => s.id === e.siteId)?.name ?? ""}` });
  }

  const terminals = deviceRows.map((d) => ({ ...d, health: deviceHealth(d.status, d.lastSeenAt) }));
  return {
    tz,
    period,
    hours,
    cost,
    prevHours,
    trendPct,
    budgetHours,
    budgetCost,
    plannedToDate,
    perSite,
    series,
    todayShifts,
    onShift: todayShifts.filter((s) => s.status === "on_shift" || (s.status === "late" && s.clockedInAt)).length,
    notStarted: todayShifts.filter((s) => s.status === "not_started").length,
    lateCount: todayShifts.filter((s) => s.late || (s.status === "late" && !s.clockedInAt)).length,
    exceptions: exceptions.sort((a, b) => b.at.getTime() - a.at.getTime()),
    newExceptionsToday: newToday,
    insights,
    terminals,
    pendingLeave: pendingLeave.length,
    sites: siteRows.map((s) => ({ id: s.id, name: s.name })),
  };
}
export type WorkforceOverview = Awaited<ReturnType<typeof workforceOverview>>;

const cachedOverview = cache((tenantId: string, siteId: string) => withTenant(tenantId, (tx) => workforceOverview(tx, tenantId, { siteId: siteId || undefined })));

/**
 * Per-request cached overview so the layout (sidebar counts) and the page share one computation.
 * Arguments are normalised: React's cache treats a missing argument and `undefined` as different keys.
 */
export function getOverview(tenantId: string, siteId?: string) {
  return cachedOverview(tenantId, siteId ?? "");
}
