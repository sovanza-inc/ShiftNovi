// Payroll export preparation (lead spec, Payroll module: validation and export preparation, no duplicate payments,
// approved data only). Pure: turns what the workspace holds for a pay period into export lines, the people who are
// blocked and why, and the CSV. No payroll provider is connected, so the CSV is for manual import.

export type PayrollPerson = {
  id: string;
  name: string;
  code: string;
  payrollId: string;
  /** From the person's payroll mapping checks. */
  ready: boolean;
  reason: string;
  /** The person's timesheet for the period is approved or locked. */
  timesheetOk: boolean;
  ordinary: number;
  overtime: number;
  leave: number;
  /** Approved and not yet exported, in cents. */
  expensesCents: number;
  mileageCents: number;
  productionCents: number;
};

export type PayrollLine = { person: PayrollPerson; ordinary: number; overtime: number; leave: number };
export type Blocked = { person: PayrollPerson; reason: string };

/**
 * `includeHours` is true for the first export of a pay period. Later exports for the same period carry only approved
 * reimbursements and production that arrived since, so hours are never exported twice.
 */
export function preparePayroll(people: PayrollPerson[], includeHours: boolean) {
  const lines: PayrollLine[] = [];
  const blocked: Blocked[] = [];
  for (const p of people) {
    const hours = includeHours ? p.ordinary + p.overtime + p.leave : 0;
    const money = p.expensesCents + p.mileageCents + p.productionCents;
    if (hours <= 0 && money <= 0) continue;
    if (!p.ready) blocked.push({ person: p, reason: p.reason || "Not ready for payroll." });
    else if (includeHours && hours > 0 && !p.timesheetOk) blocked.push({ person: p, reason: "Timesheet isn't approved yet." });
    else lines.push({ person: p, ordinary: includeHours ? p.ordinary : 0, overtime: includeHours ? p.overtime : 0, leave: includeHours ? p.leave : 0 });
  }
  const sum = (f: (l: PayrollLine) => number) => lines.reduce((n, l) => n + f(l), 0);
  return {
    lines,
    blocked,
    totals: {
      people: lines.length,
      ordinary: sum((l) => l.ordinary),
      overtime: sum((l) => l.overtime),
      leave: sum((l) => l.leave),
      expensesCents: sum((l) => l.person.expensesCents),
      mileageCents: sum((l) => l.person.mileageCents),
      productionCents: sum((l) => l.person.productionCents),
    },
  };
}
export type PayrollTotals = ReturnType<typeof preparePayroll>["totals"];

const h = (n: number) => String(Math.round(n * 100) / 100);
const d = (cents: number) => (cents / 100).toFixed(2);
const esc = (v: string) => {
  // Guard against spreadsheet formula injection from names.
  const safe = /^[=+\-@\t\r]/.test(v) && !/^-?\d/.test(v) ? `'${v}` : v;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** CSV with a byte-order mark so Excel opens it as UTF-8. Money is in plain dollars for import. */
export function payrollCsv(periodLabel: string, lines: PayrollLine[]) {
  const head = ["Period", "Employee", "ID", "Payroll ID", "Ordinary hours", "Overtime hours", "Leave hours", "Expenses", "Mileage", "Production earnings"];
  const rows = lines.map((l) => [periodLabel, l.person.name, l.person.code, l.person.payrollId, h(l.ordinary), h(l.overtime), h(l.leave), d(l.person.expensesCents), d(l.person.mileageCents), d(l.person.productionCents)]);
  return "﻿" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\r\n") + "\r\n";
}

export type ExportState = "exported" | "paid" | "voided";
export const EXPORT_STATE: Record<ExportState, { label: string; tone: "info" | "success" | "neutral" }> = {
  exported: { label: "Exported", tone: "info" },
  paid: { label: "Paid", tone: "success" },
  voided: { label: "Voided", tone: "neutral" },
};
export const exportState = (e: { paidAt: Date | null; voidedAt: Date | null }): ExportState => (e.voidedAt ? "voided" : e.paidAt ? "paid" : "exported");
/** An export can be marked paid once, and voided only while it hasn't been paid. Paid and voided exports are final. */
export const canMarkPaid = (s: ExportState) => s === "exported";
export const canVoid = (s: ExportState) => s === "exported";
