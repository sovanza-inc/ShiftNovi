import "server-only";
import { eq } from "drizzle-orm";
import type { Tx } from "@/db";
import { tenants } from "@/db/schema";
import { payPeriodAt } from "@/lib/attendance/workforce";
import { addDays } from "@/lib/dates";
import { CLAIM_STATUS, dollars, listClaims } from "@/lib/expenses";
import { fmtDay } from "@/lib/format";
import { kmText, listTrips, TRIP_STATUS, VEHICLE_TYPES } from "@/lib/mileage";
import { listRecords, PRODUCTION_STATUS, qtyText } from "@/lib/production";
import { checklistProgress, listTasks, TASK_STATUS } from "@/lib/tasks";
import type { Report, ReportFilters } from "./index";

/** Reports for the optional modules. They follow the plan: a workspace only sees the ones for modules it has. */
export type ModuleReportType = "expenses" | "mileage" | "production" | "tasks";
export const MODULE_REPORTS: Record<ModuleReportType, { title: string; description: string; module: string }> = {
  expenses: { title: "Expenses", description: "Expense claims in a pay period with category, amount, receipts and decision.", module: "expenses" },
  mileage: { title: "Mileage", description: "Mileage trips in a pay period with distance, vehicle, reimbursement and decision.", module: "mileage" },
  production: { title: "Production", description: "Production records in a pay period with quantity, unit, earnings and decision.", module: "production" },
  tasks: { title: "Tasks", description: "Tasks due or created in a pay period with checklist progress, status and reviewer.", module: "tasks" },
};
export const isModuleReport = (t: string): t is ModuleReportType => t in MODULE_REPORTS;

const uuid = (s?: string) => (s && /^[0-9a-f-]{36}$/.test(s) ? s : undefined);
const sum = <T>(list: T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0);

export async function moduleReport(tx: Tx, tenantId: string, type: ModuleReportType, f: ReportFilters): Promise<Report> {
  const [t] = await tx.select().from(tenants).where(eq(tenants.id, tenantId));
  const period = payPeriodAt(t.payPeriodStart, t.payPeriodDays, f.period ? new Date(`${f.period}T12:00:00Z`) : new Date());
  const from = period.startYmd;
  const to = addDays(period.startYmd, t.payPeriodDays - 1);
  const employeeId = uuid(f.employee);
  const base = { title: MODULE_REPORTS[type].title, periodLabel: period.label, periodStart: period.startYmd };
  const money = (c: number) => dollars(c);

  if (type === "expenses") {
    const rows = await listClaims(tx, { employeeId, from, to });
    const approved = rows.filter((r) => r.status === "approved");
    return {
      ...base,
      columns: [
        { key: "date", label: "Date" },
        { key: "person", label: "Person" },
        { key: "category", label: "Category" },
        { key: "merchant", label: "Shop or supplier" },
        { key: "description", label: "For" },
        { key: "amount", label: "Amount", numeric: true },
        { key: "receipts", label: "Receipts", numeric: true },
        { key: "status", label: "Status" },
        { key: "note", label: "Decision note" },
      ],
      rows: rows.map((r) => ({
        date: fmtDay(r.spentOn),
        person: r.person,
        category: r.category,
        merchant: r.merchant ?? "",
        description: r.description,
        amount: money(r.amountCents),
        receipts: r.receipts,
        status: CLAIM_STATUS[r.status].label,
        note: r.decisionNote ?? "",
      })),
      totals: { date: "Approved total", amount: money(sum(approved, (r) => r.amountCents)), receipts: "", status: `${approved.length} approved` },
      note: "Withdrawn and rejected claims are listed but not counted in the approved total. Mileage is reported separately.",
    };
  }

  if (type === "mileage") {
    const rows = await listTrips(tx, { employeeId, from, to });
    const approved = rows.filter((r) => r.status === "approved");
    return {
      ...base,
      columns: [
        { key: "date", label: "Date" },
        { key: "person", label: "Person" },
        { key: "route", label: "Route" },
        { key: "purpose", label: "Purpose" },
        { key: "vehicle", label: "Vehicle" },
        { key: "distance", label: "Distance", numeric: true },
        { key: "amount", label: "Reimbursement", numeric: true },
        { key: "photos", label: "Photos", numeric: true },
        { key: "status", label: "Status" },
      ],
      rows: rows.map((r) => ({
        date: fmtDay(r.tripDate),
        person: r.person,
        route: `${r.fromPlace} to ${r.toPlace}`,
        purpose: r.purpose,
        vehicle: `${VEHICLE_TYPES[r.vehicleType]}${r.registration ? ` (${r.registration})` : ""}`,
        distance: kmText(r.tenthKm),
        amount: r.vehicleType === "personal" ? money(r.amountCents) : "None",
        photos: r.photos,
        status: TRIP_STATUS[r.status].label,
      })),
      totals: { date: "Approved total", distance: kmText(sum(approved, (r) => r.tenthKm)), amount: money(sum(approved, (r) => r.amountCents)), status: `${approved.length} approved` },
      note: "Company-vehicle trips are recorded but not reimbursed.",
    };
  }

  if (type === "production") {
    const rows = await listRecords(tx, { employeeId, from, to });
    const approved = rows.filter((r) => r.status === "approved");
    const units = [...new Set(approved.map((r) => r.unit))].sort();
    return {
      ...base,
      columns: [
        { key: "date", label: "Date" },
        { key: "person", label: "Person" },
        { key: "activity", label: "Activity" },
        { key: "quantity", label: "Quantity", numeric: true },
        { key: "reference", label: "Reference" },
        { key: "earnings", label: "Earnings", numeric: true },
        { key: "status", label: "Status" },
      ],
      rows: rows.map((r) => ({
        date: fmtDay(r.workDate),
        person: r.person,
        activity: r.activity,
        quantity: `${qtyText(r.hundredths)} ${r.unit}`,
        reference: r.jobRef,
        earnings: r.rateCents === null ? "No rate" : money(r.amountCents),
        status: PRODUCTION_STATUS[r.status].label,
      })),
      totals: {
        date: "Approved total",
        quantity: units.map((u) => `${qtyText(sum(approved.filter((r) => r.unit === u), (r) => r.hundredths))} ${u}`).join(" · "),
        earnings: money(sum(approved, (r) => r.amountCents)),
        status: `${approved.length} approved`,
      },
      note: "Quantities are shown separately by unit so different measurements are never added together.",
    };
  }

  const all = await listTasks(tx, { employeeId });
  const rows = all.filter((r) => (r.dueDate ? r.dueDate >= from && r.dueDate <= to : r.createdAt.toISOString().slice(0, 10) >= from && r.createdAt.toISOString().slice(0, 10) <= to));
  return {
    ...base,
    columns: [
      { key: "due", label: "Due" },
      { key: "task", label: "Task" },
      { key: "person", label: "Person" },
      { key: "checklist", label: "Checklist", numeric: true },
      { key: "photos", label: "Photos", numeric: true },
      { key: "status", label: "Status" },
      { key: "note", label: "Reason" },
    ],
    rows: rows.map((r) => {
      const p = checklistProgress(r.checklist);
      return { due: r.dueDate ? fmtDay(r.dueDate) : "", task: r.title, person: r.person, checklist: p.total ? `${p.done} of ${p.total}` : "", photos: r.photos, status: TASK_STATUS[r.status].label, note: r.decisionNote ?? "" };
    }),
    totals: { due: "Completed", status: `${rows.filter((r) => r.status === "approved").length} of ${rows.length}` },
    note: "Tasks are included when their due date falls in the pay period, or, with no due date, when they were created in it.",
  };
}
