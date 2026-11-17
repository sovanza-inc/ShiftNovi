import "server-only";
import { and, asc, eq, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import { sequential, type Tx } from "@/db";
import { devices, employees, leaveRequests, leaveTypes, punches, sites, tenants, users } from "@/db/schema";
import { fmtDay, fmtTime, verifyLabel } from "@/lib/format";
import { periodTimesheets } from "@/lib/timesheets";
import { payPeriodAt } from "@/lib/attendance/workforce";
import { DEFAULT_TZ, addDays, ymdIn } from "@/lib/dates";

export type ReportType = "timesheet" | "attendance" | "leave" | "labour";
export const REPORTS: Record<ReportType, { title: string; description: string }> = {
  timesheet: { title: "Timesheet", description: "Hours per employee, overtime and approval status for a pay period." },
  attendance: { title: "Attendance", description: "Each day's clock-in and clock-out with source and verification method." },
  leave: { title: "Leave", description: "Leave requests in a pay period with type, hours and decision." },
  labour: { title: "Labour cost", description: "Hours and estimated cost by site against the labour budget." },
};
export const isReportType = (t: string): t is ReportType => t in REPORTS;

export type ReportFilters = { period?: string; site?: string; employee?: string; verify?: string };
export type Column = { key: string; label: string; numeric?: boolean };
export type Report = { title: string; periodLabel: string; periodStart: string; columns: Column[]; rows: Record<string, string | number>[]; totals?: Record<string, string | number>; note?: string };

const uuid = (s?: string) => (s && /^[0-9a-f-]{36}$/.test(s) ? s : undefined);
const h1 = (n: number) => Math.round(n * 10) / 10;
const statusLabel: Record<string, string> = { locked: "Locked", approved: "Approved", exceptions: "Exceptions", needs_review: "Needs review", in_progress: "In progress" };

/** Pay periods to choose from, newest first (the current one and up to 12 before it). */
export async function periodOptions(tx: Tx, tenantId: string) {
  const [t] = await tx.select().from(tenants).where(eq(tenants.id, tenantId));
  const current = payPeriodAt(t.payPeriodStart, t.payPeriodDays);
  const out: { value: string; label: string }[] = [];
  for (let s = current.startYmd, i = 0; s >= t.payPeriodStart && i < 13; s = addDays(s, -t.payPeriodDays), i++) {
    const p = payPeriodAt(t.payPeriodStart, t.payPeriodDays, new Date(`${s}T12:00:00Z`));
    out.push({ value: p.startYmd, label: i === 0 ? `${p.label} (current)` : p.label });
  }
  return out;
}

/** Build a report. The caller's tenant scope (RLS) limits it to what that user's workspace holds. */
export async function runReport(tx: Tx, tenantId: string, type: ReportType, f: ReportFilters): Promise<Report> {
  const siteId = uuid(f.site);
  const employeeId = uuid(f.employee);
  const ts = await periodTimesheets(tx, tenantId, { period: f.period, siteId });
  const base = { title: REPORTS[type].title, periodLabel: ts.period.label, periodStart: ts.period.startYmd };
  const rows = ts.rows.filter((r) => !employeeId || r.employee.id === employeeId);

  if (type === "timesheet") {
    return {
      ...base,
      columns: [
        { key: "employee", label: "Employee" },
        { key: "code", label: "ID" },
        { key: "site", label: "Site" },
        { key: "rostered", label: "Rostered h", numeric: true },
        { key: "worked", label: "Worked h", numeric: true },
        { key: "ordinary", label: "Ordinary h", numeric: true },
        { key: "overtime", label: "Overtime h", numeric: true },
        { key: "exceptions", label: "Exceptions", numeric: true },
        { key: "status", label: "Status" },
      ],
      rows: rows.map((r) => ({
        employee: `${r.employee.firstName} ${r.employee.lastName}`,
        code: r.employee.code,
        site: r.site,
        rostered: h1(r.calc.rostered),
        worked: h1(r.calc.worked),
        ordinary: h1(r.calc.ordinary),
        overtime: h1(r.calc.overtime),
        exceptions: r.calc.exceptions.length,
        status: statusLabel[r.status],
      })),
      totals: {
        employee: "Total",
        rostered: h1(sum(rows, (r) => r.calc.rostered)),
        worked: h1(sum(rows, (r) => r.calc.worked)),
        ordinary: h1(sum(rows, (r) => r.calc.ordinary)),
        overtime: h1(sum(rows, (r) => r.calc.overtime)),
        exceptions: sum(rows, (r) => r.calc.exceptions.length),
      },
    };
  }

  if (type === "labour") {
    const [siteRows] = await sequential([
      tx
        .select()
        .from(sites)
        .where(siteId ? eq(sites.id, siteId) : undefined)
        .orderBy(asc(sites.name)),
    ]);
    const by = siteRows.map((s) => {
      const list = rows.filter((r) => r.employee.siteId === s.id);
      const cost = sum(list, (r) => r.calc.worked * Number(r.employee.hourlyRate ?? 0));
      const worked = sum(list, (r) => r.calc.worked);
      return {
        site: s.name,
        people: list.length,
        rostered: h1(sum(list, (r) => r.calc.rostered)),
        worked: h1(worked),
        overtime: h1(sum(list, (r) => r.calc.overtime)),
        budget: s.budgetHours ?? "—",
        ofBudget: s.budgetHours ? `${Math.round((worked / s.budgetHours) * 100)}%` : "—",
        cost: Math.round(cost),
      };
    });
    return {
      ...base,
      columns: [
        { key: "site", label: "Site" },
        { key: "people", label: "People", numeric: true },
        { key: "rostered", label: "Rostered h", numeric: true },
        { key: "worked", label: "Worked h", numeric: true },
        { key: "overtime", label: "Overtime h", numeric: true },
        { key: "budget", label: "Budget h", numeric: true },
        { key: "ofBudget", label: "Of budget", numeric: true },
        { key: "cost", label: "Est. cost $", numeric: true },
      ],
      rows: by,
      totals: {
        site: "Total",
        people: sum(by, (r) => r.people),
        rostered: h1(sum(by, (r) => r.rostered)),
        worked: h1(sum(by, (r) => r.worked)),
        overtime: h1(sum(by, (r) => r.overtime)),
        cost: sum(by, (r) => r.cost),
      },
      note: "Estimated cost is worked hours × each employee’s ordinary rate. Overtime loadings and on-costs are calculated by payroll.",
    };
  }

  const start = ts.period.start;
  const end = ts.period.end;
  if (type === "leave") {
    const list = await tx
      .select({
        first: employees.firstName,
        last: employees.lastName,
        type: leaveTypes.name,
        start: leaveRequests.startDate,
        end: leaveRequests.endDate,
        hours: leaveRequests.hours,
        status: leaveRequests.status,
        decidedBy: users.name,
        siteId: employees.siteId,
      })
      .from(leaveRequests)
      .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
      .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
      .leftJoin(users, eq(users.id, leaveRequests.decidedBy))
      .where(
        and(
          lte(leaveRequests.startDate, addDays(ts.period.startYmd, ts.period.days - 1)),
          gte(leaveRequests.endDate, ts.period.startYmd),
          siteId ? eq(employees.siteId, siteId) : undefined,
          employeeId ? eq(leaveRequests.employeeId, employeeId) : undefined,
        ),
      )
      .orderBy(asc(leaveRequests.startDate));
    return {
      ...base,
      columns: [
        { key: "employee", label: "Employee" },
        { key: "type", label: "Leave type" },
        { key: "from", label: "From" },
        { key: "to", label: "To" },
        { key: "hours", label: "Hours", numeric: true },
        { key: "status", label: "Status" },
        { key: "decidedBy", label: "Decided by" },
      ],
      rows: list.map((l) => ({
        employee: `${l.first} ${l.last}`,
        type: l.type,
        from: fmtDay(l.start),
        to: fmtDay(l.end),
        hours: h1(Number(l.hours)),
        status: l.status[0].toUpperCase() + l.status.slice(1),
        decidedBy: l.decidedBy ?? "—",
      })),
      totals: {
        employee: "Approved total",
        hours: h1(
          sum(
            list.filter((l) => l.status === "approved"),
            (l) => Number(l.hours),
          ),
        ),
      },
    };
  }

  // Attendance: one row per employee per day with first in, last out and how the clock-in was verified.
  const list = await tx
    .select({
      employeeId: punches.employeeId,
      at: punches.punchedAt,
      type: punches.type,
      source: punches.source,
      verify: punches.verifyMode,
      onSite: punches.withinGeofence,
      device: devices.name,
      site: sites.name,
      first: employees.firstName,
      last: employees.lastName,
    })
    .from(punches)
    .innerJoin(employees, eq(employees.id, punches.employeeId))
    .leftJoin(devices, eq(devices.id, punches.deviceId))
    .leftJoin(sites, eq(sites.id, punches.siteId))
    .where(
      and(
        gte(punches.punchedAt, start),
        lt(punches.punchedAt, end),
        isNull(punches.voidedAt),
        siteId ? eq(punches.siteId, siteId) : undefined,
        employeeId ? eq(punches.employeeId, employeeId) : undefined,
      ),
    )
    .orderBy(asc(punches.punchedAt));
  const hoursOf = new Map<string, number>(rows.flatMap((r) => r.calc.days.map((d) => [`${r.employee.id}|${d.ymd}`, d.worked] as [string, number])));
  const days = new Map<string, typeof list>();
  for (const p of list) {
    const k = `${p.employeeId}|${ymdIn(p.at, DEFAULT_TZ)}`;
    days.set(k, [...(days.get(k) ?? []), p]);
  }
  const verifyOf = (p: (typeof list)[number]) =>
    p.source === "manual"
      ? "Edited"
      : p.source === "terminal"
        ? (p.verify ? verifyLabel[p.verify] : "—") + (p.verify === "card" || p.verify === "password" ? " · weak" : "")
        : p.onSite === false
          ? "Location · outside"
          : "Location · on site";
  let out = [...days.entries()].map(([k, ps]) => {
    const firstIn = ps.find((p) => p.type === "in") ?? ps[0];
    const lastOut = [...ps].reverse().find((p) => p.type === "out");
    return {
      date: fmtDay(k.split("|")[1]),
      employee: `${firstIn.first} ${firstIn.last}`,
      site: firstIn.site ?? "—",
      in: firstIn.type === "in" ? fmtTime(firstIn.at) : "—",
      out: lastOut ? fmtTime(lastOut.at) : "missing",
      source: firstIn.source === "terminal" ? (firstIn.device ?? "Terminal") : firstIn.source === "manual" ? "Manual" : firstIn.source === "web" ? "Browser" : "Mobile",
      verify: verifyOf(firstIn),
      hours: h1(hoursOf.get(k) ?? 0),
      _weak: firstIn.verify === "card" || firstIn.verify === "password" ? 1 : 0,
      _manual: ps.some((p) => p.source === "manual") ? 1 : 0,
      _mobile: firstIn.source === "web" || firstIn.source === "mobile" ? 1 : 0,
    };
  });
  if (f.verify === "weak") out = out.filter((r) => r._weak);
  else if (f.verify === "manual") out = out.filter((r) => r._manual);
  else if (f.verify === "location") out = out.filter((r) => r._mobile);
  else if (f.verify === "biometric") out = out.filter((r) => !r._weak && !r._manual && !r._mobile);
  return {
    ...base,
    columns: [
      { key: "date", label: "Date" },
      { key: "employee", label: "Employee" },
      { key: "site", label: "Site" },
      { key: "in", label: "In" },
      { key: "out", label: "Out" },
      { key: "source", label: "Source" },
      { key: "verify", label: "Verify" },
      { key: "hours", label: "Hours", numeric: true },
    ],
    rows: out.map((r) => ({ date: r.date, employee: r.employee, site: r.site, in: r.in, out: r.out, source: r.source, verify: r.verify, hours: r.hours })),
    totals: { date: "Total", hours: h1(sum(out, (r) => r.hours)) },
  };
}

function sum<T>(list: T[], f: (x: T) => number) {
  return list.reduce((n, x) => n + f(x), 0);
}

/** CSV with a byte-order mark so Excel opens it as UTF-8. */
export function toCsv(r: Report) {
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    // Guard against spreadsheet formula injection from names or notes.
    const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [r.columns.map((c) => esc(c.label)).join(","), ...r.rows.map((row) => r.columns.map((c) => esc(row[c.key])).join(","))];
  if (r.totals) lines.push(r.columns.map((c) => esc(r.totals![c.key] ?? "")).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export async function reportPickers(tx: Tx, tenantId: string) {
  const [periods, siteRows, staff] = await sequential([
    periodOptions(tx, tenantId),
    tx.select({ id: sites.id, name: sites.name }).from(sites).orderBy(asc(sites.name)),
    tx
      .select({ id: employees.id, name: employees.firstName, last: employees.lastName })
      .from(employees)
      .where(inArray(employees.status, ["active", "inactive"]))
      .orderBy(asc(employees.firstName)),
  ]);
  return { periods, sites: siteRows, staff: staff.map((s) => ({ id: s.id, name: `${s.name} ${s.last}` })) };
}
