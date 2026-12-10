import { describe, expect, it } from "vitest";
import { type PayrollPerson, payrollCsv, preparePayroll } from "./run-rules";

const person = (o: Partial<PayrollPerson> = {}): PayrollPerson => ({
  id: "e1",
  name: "Sarah Nguyen",
  code: "E001",
  payrollId: "XERO-1",
  ready: true,
  reason: "",
  timesheetOk: true,
  ordinary: 38,
  overtime: 2,
  leave: 0,
  expensesCents: 2450,
  mileageCents: 3740,
  productionCents: 2500,
  ...o,
});

describe("preparePayroll", () => {
  it("includes a ready person with an approved timesheet and totals everything", () => {
    const r = preparePayroll([person(), person({ id: "e2", name: "Liam", ordinary: 10, overtime: 0, expensesCents: 0, mileageCents: 0, productionCents: 0 })], true);
    expect(r.lines).toHaveLength(2);
    expect(r.blocked).toEqual([]);
    expect(r.totals).toMatchObject({ people: 2, ordinary: 48, overtime: 2, expensesCents: 2450, mileageCents: 3740, productionCents: 2500 });
  });
  it("skips people with nothing to pay", () => {
    expect(preparePayroll([person({ ordinary: 0, overtime: 0, expensesCents: 0, mileageCents: 0, productionCents: 0 })], true).lines).toEqual([]);
  });
  it("blocks people who aren't ready, with the reason", () => {
    const r = preparePayroll([person({ ready: false, reason: "No payroll ID." })], true);
    expect(r.lines).toEqual([]);
    expect(r.blocked[0].reason).toBe("No payroll ID.");
  });
  it("blocks hours that aren't approved", () => {
    const r = preparePayroll([person({ timesheetOk: false })], true);
    expect(r.blocked[0].reason).toContain("Timesheet");
  });
  it("leaves hours out of a later export for the same period", () => {
    const r = preparePayroll([person({ timesheetOk: false })], false);
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]).toMatchObject({ ordinary: 0, overtime: 0, leave: 0 });
    expect(r.totals).toMatchObject({ ordinary: 0, expensesCents: 2450 });
  });
  it("skips a person who has only hours when hours were already exported", () => {
    expect(preparePayroll([person({ expensesCents: 0, mileageCents: 0, productionCents: 0 })], false).lines).toEqual([]);
  });
});

describe("payrollCsv", () => {
  it("writes a header and one row per line with money in dollars", () => {
    const csv = payrollCsv("7 Dec – 20 Dec 2026", preparePayroll([person()], true).lines);
    const rows = csv.replace("﻿", "").trim().split("\r\n");
    expect(rows[0]).toBe("Period,Employee,ID,Payroll ID,Ordinary hours,Overtime hours,Leave hours,Expenses,Mileage,Production earnings");
    expect(rows[1]).toBe("7 Dec – 20 Dec 2026,Sarah Nguyen,E001,XERO-1,38,2,0,24.50,37.40,25.00");
  });
  it("neutralises spreadsheet formulas and quotes commas", () => {
    const csv = payrollCsv("p", preparePayroll([person({ name: "=cmd|x", code: "a,b" })], true).lines);
    expect(csv).toContain("'=cmd|x");
    expect(csv).toContain('"a,b"');
  });
});

import { canMarkPaid, canVoid, exportState } from "./run-rules";

describe("export state", () => {
  const d = new Date();
  it("is exported until paid or voided", () => {
    expect(exportState({ paidAt: null, voidedAt: null })).toBe("exported");
    expect(exportState({ paidAt: d, voidedAt: null })).toBe("paid");
    expect(exportState({ paidAt: null, voidedAt: d })).toBe("voided");
  });
  it("lets only an exported export be paid or voided, so paid ones are final", () => {
    expect([canMarkPaid("exported"), canMarkPaid("paid"), canMarkPaid("voided")]).toEqual([true, false, false]);
    expect([canVoid("exported"), canVoid("paid"), canVoid("voided")]).toEqual([true, false, false]);
  });
});
