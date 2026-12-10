import "server-only";
import { and, asc, eq, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import { sequential, type Tx } from "@/db";
import { devices, documentCategories, documents, employees, formRequests, formTemplates, leaveRequests, leaveTypes, punches, shifts, sites, tenants, users } from "@/db/schema";
import { fmtDay, fmtTime, verifyLabel } from "@/lib/format";
import { periodTimesheets } from "@/lib/timesheets";
import { payPeriodAt } from "@/lib/attendance/workforce";
import { DEFAULT_TZ, addDays, ymdIn } from "@/lib/dates";
import { canView, expiryStatus } from "@/lib/documents";
import { companyMappings, exportReadiness, payCategories } from "@/lib/payroll";
import { STATUS_LABEL, formStatus } from "@/lib/forms/rules";
import { EXPIRY, VERIFY } from "@/lib/documents/labels";
import { MODULE_REPORTS, type ModuleReportType, isModuleReport, moduleReport } from "./modules";
export { MODULE_REPORTS, isModuleReport };
import { EARLY_WINDOW_MIN, LATE_GRACE_MIN, absences, lateArrivals, type ShiftRef } from "./shift-attendance";

export type ReportType = "timesheet" | "attendance" | "leave" | "labour" | "documents" | "late" | "absent" | "missing" | "forms" | "payroll" | ModuleReportType;
export const REPORTS: Record<ReportType, { title: string; description: string }> = {
  ...MODULE_REPORTS,
  timesheet: { title: "Timesheet", description: "Hours per employee, overtime and approval status for a pay period." },
  attendance: { title: "Attendance", description: "Each day's clock-in and clock-out with source and verification method." },
  leave: { title: "Leave", description: "Leave requests in a pay period with type, hours and decision." },
  labour: { title: "Labour cost", description: "Hours and estimated cost by site against the labour budget." },
  documents: { title: "Documents", description: "Every person's documents with expiry, verification, signature and acknowledgement status." },
  late: { title: "Late arrivals", description: "Rostered shifts clocked into more than 5 minutes after the start." },
  absent: { title: "Absences", description: "Rostered shifts that ended with no clock-in and no approved leave." },
  payroll: { title: "Payroll readiness", description: "Hours per person for a pay period and whether they are ready to export to payroll." },
  forms: { title: "Forms", description: "Assigned and submitted forms in a pay period with due date, status and reviewer." },
  missing: { title: "Missing punches", description: "Days with a clock-in but no clock-out, or a clock-out with no clock-in." },
};
/** Reports that can be emailed on a schedule. */
export const SCHEDULABLE: ReportType[] = ["timesheet", "attendance", "leave", "labour", "late", "absent", "missing", "forms", "payroll"];
export const isReportType = (t: string): t is ReportType => t in REPORTS;

export type ReportFilters = { period?: string; site?: string; employee?: string; verify?: string; docStatus?: string; category?: string };
export type ReportViewer = { role: "admin" | "manager" | "employee" };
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
export async function runReport(tx: Tx, tenantId: string, type: ReportType, f: ReportFilters, viewer: ReportViewer = { role: "manager" }): Promise<Report> {
  if (type === "documents") return documentsReport(tx, f, viewer);
  if (isModuleReport(type)) return moduleReport(tx, tenantId, type, f);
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
  if (type === "missing") {
    const out = rows
      .flatMap((r) => r.calc.exceptions.flatMap((x) => (x.kind === "missing_out" || x.kind === "missing_in" ? [{ r, x }] : [])))
      .sort((a, b) => a.x.day.localeCompare(b.x.day) || a.r.employee.firstName.localeCompare(b.r.employee.firstName));
    return {
      ...base,
      columns: [
        { key: "date", label: "Date" },
        { key: "employee", label: "Employee" },
        { key: "code", label: "ID" },
        { key: "site", label: "Site" },
        { key: "issue", label: "Issue" },
      ],
      rows: out.map(({ r, x }) => ({
        date: fmtDay(x.day),
        employee: `${r.employee.firstName} ${r.employee.lastName}`,
        code: r.employee.code,
        site: r.site,
        issue: x.kind === "missing_out" ? "Clocked in, no clock-out" : "Clocked out, no clock-in",
      })),
      totals: { date: "Total", issue: `${out.length}` },
      note: "Fix these on the employee's timesheet by adding or correcting the missing punch.",
    };
  }

  if (type === "late" || type === "absent") {
    const now = new Date();
    const [shiftRows, inRows, leaveRows] = await sequential([
      tx
        .select({ id: shifts.id, employeeId: shifts.employeeId, siteId: shifts.siteId, startsAt: shifts.startsAt, endsAt: shifts.endsAt })
        .from(shifts)
        .where(
          and(
            gte(shifts.startsAt, start),
            lt(shifts.startsAt, end),
            eq(shifts.status, "published"),
            siteId ? eq(shifts.siteId, siteId) : undefined,
            employeeId ? eq(shifts.employeeId, employeeId) : undefined,
          ),
        ),
      tx
        .select({ employeeId: punches.employeeId, punchedAt: punches.punchedAt })
        .from(punches)
        .where(and(gte(punches.punchedAt, new Date(start.getTime() - EARLY_WINDOW_MIN * 60_000)), lt(punches.punchedAt, end), isNull(punches.voidedAt), inArray(punches.type, ["in", "ot_in"]))),
      tx
        .select({ employeeId: leaveRequests.employeeId, startDate: leaveRequests.startDate, endDate: leaveRequests.endDate })
        .from(leaveRequests)
        .where(and(eq(leaveRequests.status, "approved"), lte(leaveRequests.startDate, addDays(ts.period.startYmd, ts.period.days - 1)), gte(leaveRequests.endDate, ts.period.startYmd))),
    ]);
    const ins = inRows.flatMap((p) => (p.employeeId ? [{ employeeId: p.employeeId, punchedAt: p.punchedAt }] : []));
    const mine: ShiftRef[] = shiftRows.flatMap((s) => (s.employeeId ? [{ ...s, employeeId: s.employeeId }] : []));
    const who = new Map(ts.rows.map((r) => [r.employee.id, r.employee]));
    // Someone rostered but with no punches may be missing from the timesheet rows, so look them up.
    const missingIds = [...new Set(mine.map((s) => s.employeeId))].filter((id) => !who.has(id));
    const extra = missingIds.length ? await tx.select().from(employees).where(inArray(employees.id, missingIds)) : [];
    for (const e of extra) who.set(e.id, e);
    const siteName = new Map(ts.sites.map((x) => [x.id, x.name]));
    const label = (id: string) => {
      const e = who.get(id);
      return { employee: e ? `${e.firstName} ${e.lastName}` : "—", code: e?.code ?? "—" };
    };
    const when = (s: ShiftRef) => `${fmtTime(s.startsAt)}–${fmtTime(s.endsAt)}`;
    if (type === "late") {
      const out = lateArrivals(mine, ins).sort((a, b) => a.shift.startsAt.getTime() - b.shift.startsAt.getTime());
      return {
        ...base,
        columns: [
          { key: "date", label: "Date" },
          { key: "employee", label: "Employee" },
          { key: "code", label: "ID" },
          { key: "site", label: "Site" },
          { key: "shift", label: "Shift" },
          { key: "in", label: "Clocked in" },
          { key: "late", label: "Minutes late", numeric: true },
        ],
        rows: out.map(({ shift, firstIn, minutesLate }) => ({
          date: fmtDay(ymdIn(shift.startsAt, DEFAULT_TZ)),
          ...label(shift.employeeId),
          site: siteName.get(shift.siteId) ?? "—",
          shift: when(shift),
          in: fmtTime(firstIn),
          late: minutesLate,
        })),
        totals: { date: "Total", late: sum(out, (r) => r.minutesLate) },
        note: `Counts the first clock-in for the shift; up to ${LATE_GRACE_MIN} minutes after the start is on time.`,
      };
    }
    const out = absences(mine, ins, leaveRows, now, DEFAULT_TZ).sort((a, b) => a.shift.startsAt.getTime() - b.shift.startsAt.getTime());
    return {
      ...base,
      columns: [
        { key: "date", label: "Date" },
        { key: "employee", label: "Employee" },
        { key: "code", label: "ID" },
        { key: "site", label: "Site" },
        { key: "shift", label: "Shift" },
      ],
      rows: out.map(({ shift }) => ({ date: fmtDay(ymdIn(shift.startsAt, DEFAULT_TZ)), ...label(shift.employeeId), site: siteName.get(shift.siteId) ?? "—", shift: when(shift) })),
      totals: { date: "Total", shift: `${out.length}` },
      note: "Only published shifts that have finished. Days covered by approved leave are left out.",
    };
  }

  if (type === "payroll") {
    const { company, leave } = await companyMappings(tx, tenantId);
    const leaveRows = await tx
      .select({ employeeId: leaveRequests.employeeId, hours: leaveRequests.hours })
      .from(leaveRequests)
      .where(and(eq(leaveRequests.status, "approved"), gte(leaveRequests.startDate, ts.period.startYmd), lte(leaveRequests.startDate, addDays(ts.period.startYmd, ts.period.days - 1))));
    const leaveH = new Map<string, number>();
    for (const l of leaveRows) leaveH.set(l.employeeId, (leaveH.get(l.employeeId) ?? 0) + Number(l.hours));
    const out = rows.map((r) => {
      const e = r.employee;
      const cats = payCategories({ hourlyRate: e.hourlyRate ? Number(e.hourlyRate) : null, leaveTypes: leave, company, person: e.payrollMappings });
      return { r, ready: exportReadiness({ excluded: e.payrollExcluded, externalId: e.payrollExternalId, rows: cats }), leave: leaveH.get(e.id) ?? 0 };
    });
    const blocked = out.filter((o) => !o.ready.ready && o.ready.label === "Blocked").length;
    return {
      ...base,
      columns: [
        { key: "employee", label: "Employee" },
        { key: "code", label: "ID" },
        { key: "payrollId", label: "Payroll ID" },
        { key: "ordinary", label: "Ordinary h", numeric: true },
        { key: "overtime", label: "Overtime h", numeric: true },
        { key: "leave", label: "Leave h", numeric: true },
        { key: "timesheet", label: "Timesheet" },
        { key: "status", label: "Export" },
        { key: "detail", label: "Detail" },
      ],
      rows: out.map(({ r, ready, leave: lh }) => ({
        employee: `${r.employee.firstName} ${r.employee.lastName}`,
        code: r.employee.code,
        payrollId: r.employee.payrollExternalId ?? "—",
        ordinary: h1(r.calc.ordinary),
        overtime: h1(r.calc.overtime),
        leave: h1(lh),
        timesheet: statusLabel[r.status],
        status: ready.label,
        detail: ready.detail || "—",
      })),
      totals: {
        employee: "Total",
        ordinary: h1(sum(out, (o) => o.r.calc.ordinary)),
        overtime: h1(sum(out, (o) => o.r.calc.overtime)),
        leave: h1(sum(out, (o) => o.leave)),
        status: blocked ? `${blocked} blocked` : "",
      },
      note: "No payroll provider is connected yet, so nothing is sent. Blocked people need a payroll ID or a pay category mapping first.",
    };
  }

  if (type === "forms") {
    const today = ymdIn(new Date());
    const list = await tx
      .select({
        name: formTemplates.name,
        first: employees.firstName,
        last: employees.lastName,
        siteId: employees.siteId,
        occurrence: formRequests.occurrence,
        dueDate: formRequests.dueDate,
        status: formRequests.status,
        review: formRequests.review,
        submittedAt: formRequests.submittedAt,
        reviewedBy: users.name,
      })
      .from(formRequests)
      .innerJoin(formTemplates, eq(formTemplates.id, formRequests.templateId))
      .innerJoin(employees, eq(employees.id, formRequests.employeeId))
      .leftJoin(users, eq(users.id, formRequests.reviewedBy))
      .where(
        and(
          gte(formRequests.occurrence, ts.period.startYmd),
          lte(formRequests.occurrence, addDays(ts.period.startYmd, ts.period.days - 1)),
          siteId ? eq(employees.siteId, siteId) : undefined,
          employeeId ? eq(formRequests.employeeId, employeeId) : undefined,
        ),
      )
      .orderBy(asc(formRequests.occurrence), asc(formTemplates.name));
    const siteName = new Map(ts.sites.map((x) => [x.id, x.name]));
    const out = list.map((l) => ({ l, status: formStatus(l, today) }));
    const overdue = out.filter((o) => o.status === "overdue").length;
    return {
      ...base,
      columns: [
        { key: "form", label: "Form" },
        { key: "employee", label: "Employee" },
        { key: "site", label: "Site" },
        { key: "date", label: "Date" },
        { key: "due", label: "Due" },
        { key: "status", label: "Status" },
        { key: "submitted", label: "Submitted" },
        { key: "reviewedBy", label: "Reviewed by" },
      ],
      rows: out.map(({ l, status }) => ({
        form: l.name,
        employee: `${l.first} ${l.last}`,
        site: l.siteId ? (siteName.get(l.siteId) ?? "—") : "—",
        date: fmtDay(l.occurrence),
        due: l.dueDate ? fmtDay(l.dueDate) : "—",
        status: STATUS_LABEL[status],
        submitted: l.submittedAt ? fmtDay(ymdIn(l.submittedAt, DEFAULT_TZ)) : "—",
        reviewedBy: l.reviewedBy ?? "—",
      })),
      totals: { form: "Total", status: overdue ? `${overdue} overdue` : "" },
      note: "Forms are listed by the date they were assigned for. Status combines submission and review.",
    };
  }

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

export const DOC_STATUS_FILTERS = [
  ["expiring", "Expiring soon (30 days)"],
  ["expired", "Expired"],
  ["valid", "Valid"],
  ["none", "No expiry"],
  ["awaiting", "Awaiting signature or acknowledgement"],
  ["unverified", "Verification pending or rejected"],
] as const;

/** D7 documents export: one row per active document the viewer may see (managers never see confidential ones). */
async function documentsReport(tx: Tx, f: ReportFilters, viewer: ReportViewer): Promise<Report> {
  const today = ymdIn(new Date());
  const categoryId = uuid(f.category);
  const rows = await tx
    .select({ d: documents, category: documentCategories.name, first: employees.firstName, last: employees.lastName, code: employees.code })
    .from(documents)
    .innerJoin(employees, eq(employees.id, documents.employeeId))
    .innerJoin(documentCategories, eq(documentCategories.id, documents.categoryId))
    .where(and(isNull(documents.archivedAt), inArray(employees.status, ["active", "inactive"]), categoryId ? eq(documents.categoryId, categoryId) : undefined))
    .orderBy(asc(documents.expiryDate), asc(employees.firstName), asc(documents.name));
  const visible = rows.filter((r) => canView(r.d, { role: viewer.role, employeeId: null }));
  const withStatus = visible.map((r) => ({ ...r, status: expiryStatus(r.d.expiryDate, today) }));
  const kept = withStatus.filter((r) => {
    switch (f.docStatus) {
      case "expiring":
      case "expired":
      case "valid":
      case "none":
        return r.status === f.docStatus;
      case "awaiting":
        return (r.d.needsSignature && !r.d.signedAt) || (r.d.needsAck && !r.d.acknowledgedAt);
      case "unverified":
        return r.d.verification === "pending" || r.d.verification === "rejected";
      default:
        return true;
    }
  });
  const hidden = rows.length - visible.length;
  const date = (ymd: string | null) => ymd ?? "";
  return {
    title: REPORTS.documents.title,
    periodLabel: `As at ${today}`,
    periodStart: today,
    columns: [
      { key: "person", label: "Person" },
      { key: "code", label: "ID" },
      { key: "category", label: "Category" },
      { key: "document", label: "Document" },
      { key: "type", label: "Type" },
      { key: "number", label: "Number" },
      { key: "expiry", label: "Expiry" },
      { key: "status", label: "Expiry status" },
      { key: "verification", label: "Verification" },
      { key: "signature", label: "Signature" },
      { key: "ack", label: "Acknowledgement" },
      { key: "confidential", label: "Confidential" },
    ],
    rows: kept.map((r) => ({
      person: `${r.first} ${r.last}`,
      code: r.code ?? "",
      category: r.category,
      document: r.d.name,
      type: r.d.docType ?? "",
      number: r.d.number ?? "",
      expiry: date(r.d.expiryDate),
      status: EXPIRY[r.status][0],
      verification: VERIFY[r.d.verification]?.[0] ?? "Not required",
      signature: r.d.needsSignature ? (r.d.signedAt ? "Signed" : "Awaiting") : "Not required",
      ack: r.d.needsAck ? (r.d.acknowledgedAt ? "Acknowledged" : "Awaiting") : "Not required",
      confidential: r.d.confidential ? "Yes" : "",
    })),
    note: hidden > 0 ? `${hidden} confidential document${hidden === 1 ? " is" : "s are"} not shown: only workspace admins can see them.` : "Archived documents are not included.",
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
  const [periods, siteRows, staff, categories] = await sequential([
    periodOptions(tx, tenantId),
    tx.select({ id: sites.id, name: sites.name }).from(sites).orderBy(asc(sites.name)),
    tx
      .select({ id: employees.id, name: employees.firstName, last: employees.lastName })
      .from(employees)
      .where(inArray(employees.status, ["active", "inactive"]))
      .orderBy(asc(employees.firstName)),
    tx.select({ id: documentCategories.id, name: documentCategories.name }).from(documentCategories).orderBy(asc(documentCategories.sortOrder), asc(documentCategories.name)),
  ]);
  return { periods, sites: siteRows, staff: staff.map((s) => ({ id: s.id, name: `${s.name} ${s.last}` })), categories };
}
