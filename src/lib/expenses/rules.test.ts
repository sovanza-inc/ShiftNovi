import { describe, expect, it } from "vitest";
import { decisionError, dollars, isDuplicate, parseClaim, totals } from "./rules";

const CAT = "11111111-1111-1111-1111-111111111111";
const ok = { categoryId: CAT, amount: "24.50", spentOn: "2026-12-01", merchant: "  Shell  ", description: "Fuel  for the van" };

describe("parseClaim", () => {
  it("accepts a good claim and cleans the text", () => {
    const r = parseClaim(ok, "2026-12-09");
    expect(r).toEqual({ value: { categoryId: CAT, amountCents: 2450, spentOn: "2026-12-01", merchant: "Shell", description: "Fuel for the van" } });
  });
  it("works in whole cents", () => {
    expect(parseClaim({ ...ok, amount: "0.29" }, "2026-12-09")).toMatchObject({ value: { amountCents: 29 } });
    expect(parseClaim({ ...ok, amount: "19.99" }, "2026-12-09")).toMatchObject({ value: { amountCents: 1999 } });
  });
  it("refuses bad amounts", () => {
    for (const amount of ["", "0", "-5", "abc", "10000.01", "1.234"]) expect(parseClaim({ ...ok, amount }, "2026-12-09")).toHaveProperty("errors.amount");
  });
  it("refuses future, invalid and very old dates", () => {
    expect(parseClaim({ ...ok, spentOn: "2026-12-10" }, "2026-12-09")).toHaveProperty("errors.spentOn");
    expect(parseClaim({ ...ok, spentOn: "2026-02-30" }, "2026-12-09")).toHaveProperty("errors.spentOn");
    expect(parseClaim({ ...ok, spentOn: "2025-01-01" }, "2026-12-09")).toHaveProperty("errors.spentOn");
    expect(parseClaim({ ...ok, spentOn: "2026-12-09" }, "2026-12-09")).toHaveProperty("value");
  });
  it("needs a category and a description", () => {
    const r = parseClaim({ ...ok, categoryId: "", description: "x" }, "2026-12-09");
    expect(Object.keys((r as { errors: object }).errors).sort()).toEqual(["categoryId", "description"]);
  });
});

describe("isDuplicate", () => {
  const base = { employeeId: "e1", categoryId: CAT, amountCents: 2450, spentOn: "2026-12-01" };
  it("matches the same claim, but not rejected or withdrawn ones", () => {
    expect(isDuplicate(base, [{ ...base, status: "submitted" }])).toBe(true);
    expect(isDuplicate(base, [{ ...base, status: "approved" }])).toBe(true);
    expect(isDuplicate(base, [{ ...base, status: "rejected" }])).toBe(false);
    expect(isDuplicate(base, [{ ...base, status: "withdrawn" }])).toBe(false);
  });
  it("ignores other people, amounts and dates", () => {
    expect(isDuplicate(base, [{ ...base, employeeId: "e2", status: "approved" }])).toBe(false);
    expect(isDuplicate(base, [{ ...base, amountCents: 2451, status: "approved" }])).toBe(false);
    expect(isDuplicate(base, [{ ...base, spentOn: "2026-12-02", status: "approved" }])).toBe(false);
  });
});

describe("totals, dollars and decisions", () => {
  it("totals by status", () => {
    const t = totals([
      { status: "approved", amountCents: 1000 },
      { status: "approved", amountCents: 250 },
      { status: "submitted", amountCents: 500 },
      { status: "withdrawn", amountCents: 999 },
    ]);
    expect(t.approved).toEqual({ count: 2, cents: 1250 });
    expect(t.submitted).toEqual({ count: 1, cents: 500 });
    expect(t.rejected).toEqual({ count: 0, cents: 0 });
  });
  it("formats dollars", () => {
    expect(dollars(1250)).toBe("$12.50");
    expect(dollars(123456)).toBe("$1,234.56");
  });
  it("needs a reason to reject", () => {
    expect(decisionError("rejected", " ")).not.toBeNull();
    expect(decisionError("rejected", "No receipt")).toBeNull();
    expect(decisionError("approved", "")).toBeNull();
  });
});
