import { describe, expect, it } from "vitest";
import { decisionError, earningsCents, isDuplicateRecord, parseActivity, parseRecord, qtyText, summariseApproved, toHundredths, totals, usualAlert } from "./rules";

const ID = "00000000-0000-0000-0000-000000000001";
const ok = { activityId: ID, date: "2026-12-01", quantity: "12.5", jobRef: "  JOB  42 ", note: " done " };

describe("parseRecord", () => {
  it("accepts a record and stores hundredths", () => {
    expect(parseRecord(ok, "2026-12-10")).toEqual({ value: { activityId: ID, date: "2026-12-01", hundredths: 1250, jobRef: "JOB 42", note: "done" } });
  });
  it("refuses bad quantities", () => {
    for (const quantity of ["", "0", "-2", "abc", "100001", "1.234"]) expect(parseRecord({ ...ok, quantity }, "2026-12-10")).toHaveProperty("errors.quantity");
  });
  it("checks the date and activity", () => {
    expect(parseRecord({ ...ok, date: "2026-12-11" }, "2026-12-10")).toHaveProperty("errors.date");
    expect(parseRecord({ ...ok, date: "2025-01-01" }, "2026-12-10")).toHaveProperty("errors.date");
    expect(parseRecord({ ...ok, activityId: "" }, "2026-12-10")).toHaveProperty("errors.activityId");
  });
  it("limits the reference and note", () => {
    expect(parseRecord({ ...ok, jobRef: "x".repeat(61) }, "2026-12-10")).toHaveProperty("errors.jobRef");
    expect(parseRecord({ ...ok, note: "x".repeat(301) }, "2026-12-10")).toHaveProperty("errors.note");
  });
});

describe("parseActivity", () => {
  it("accepts an activity with a rate in dollars per unit", () => {
    expect(parseActivity({ name: " Rooms  cleaned ", unit: " Rooms ", rate: "2.35" })).toEqual({ value: { name: "Rooms cleaned", unit: "rooms", rateCents: 235 } });
    expect(parseActivity({ name: "Packing", unit: "boxes", rate: "0.125" })).toEqual({ value: { name: "Packing", unit: "boxes", rateCents: 12.5 } });
  });
  it("allows no rate", () => {
    expect(parseActivity({ name: "Jobs done", unit: "jobs", rate: "" })).toEqual({ value: { name: "Jobs done", unit: "jobs", rateCents: null } });
  });
  it("refuses bad input", () => {
    expect(parseActivity({ name: "a", unit: "x", rate: "" })).toHaveProperty("errors.name");
    expect(parseActivity({ name: "Ok", unit: "", rate: "" })).toHaveProperty("errors.unit");
    for (const rate of ["-1", "abc", "10001", "1.23456"]) expect(parseActivity({ name: "Ok", unit: "u", rate })).toHaveProperty("errors.rate");
  });
});

describe("earnings and text", () => {
  it("multiplies quantity by the rate", () => {
    expect(earningsCents(1250, 235)).toBe(2938);
    expect(earningsCents(1250, null)).toBe(0);
    expect(earningsCents(100, 12.5)).toBe(13);
  });
  it("converts and formats quantities", () => {
    expect(toHundredths(12.5)).toBe(1250);
    expect(qtyText(1250)).toBe("12.5");
    expect(qtyText(100000)).toBe("1,000");
  });
});

describe("isDuplicateRecord", () => {
  const base = { employeeId: "e1", activityId: ID, date: "2026-12-01", hundredths: 1250, jobRef: "JOB 42" };
  it("matches the same record unless rejected or withdrawn, ignoring case in the reference", () => {
    expect(isDuplicateRecord(base, [{ ...base, jobRef: "job 42", status: "approved" }])).toBe(true);
    expect(isDuplicateRecord(base, [{ ...base, status: "submitted" }])).toBe(true);
    expect(isDuplicateRecord(base, [{ ...base, status: "rejected" }])).toBe(false);
    expect(isDuplicateRecord(base, [{ ...base, status: "withdrawn" }])).toBe(false);
    expect(isDuplicateRecord(base, [{ ...base, hundredths: 1300, status: "approved" }])).toBe(false);
  });
});

describe("usualAlert, summaries and decisions", () => {
  it("flags a quantity far above the usual only with enough history", () => {
    expect(usualAlert(5000, [1000, 1000], "units")).toBeNull();
    expect(usualAlert(5000, [1000, 1000, 1000], "units")).toContain("5×");
    expect(usualAlert(2000, [1000, 1000, 1000], "units")).toBeNull();
  });
  it("sums approved records separately by unit", () => {
    const s = summariseApproved([
      { status: "approved", unit: "rooms", hundredths: 1000, amountCents: 2350 },
      { status: "approved", unit: "rooms", hundredths: 500, amountCents: 1175 },
      { status: "approved", unit: "boxes", hundredths: 200, amountCents: 0 },
      { status: "submitted", unit: "rooms", hundredths: 9999, amountCents: 9999 },
    ]);
    expect(s.units).toEqual([
      { unit: "boxes", hundredths: 200, cents: 0, count: 1 },
      { unit: "rooms", hundredths: 1500, cents: 3525, count: 2 },
    ]);
    expect(s.records).toBe(3);
    expect(s.cents).toBe(3525);
  });
  it("totals by status", () => {
    expect(
      totals([
        { status: "approved", amountCents: 100 },
        { status: "approved", amountCents: 50 },
        { status: "withdrawn", amountCents: 999 },
      ]).approved,
    ).toEqual({ count: 2, cents: 150 });
  });
  it("needs a reason only to reject", () => {
    expect(decisionError("rejected", "")).not.toBeNull();
    expect(decisionError("approved", "")).toBeNull();
  });
});
