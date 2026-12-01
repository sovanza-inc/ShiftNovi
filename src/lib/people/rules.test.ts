import { describe, expect, it } from "vitest";
import { fromE164, managerError, personIdError, probationEnd, tabsFor, toE164 } from "./rules";

describe("Person ID", () => {
  it("accepts the spec's examples", () => {
    for (const id of ["1045", "001045", "EMP1045", "STU1001", "ABC123"]) expect(personIdError(id)).toBeNull();
  });
  it("rejects the spec's invalid examples", () => {
    for (const id of ["EMP-1045", "EMP 1045", "EMP@1045", "", "ABCDEFGHIJ"]) expect(personIdError(id)).not.toBeNull();
  });
});

describe("phone numbers", () => {
  it("normalises Australian mobiles to E.164", () => {
    expect(toE164("61", "0412 345 678")).toEqual({ ok: true, value: "+61412345678" });
    expect(toE164("61", "412345678")).toEqual({ ok: true, value: "+61412345678" });
  });
  it("rejects short Australian numbers", () => {
    expect(toE164("61", "0412 345").ok).toBe(false);
  });
  it("accepts other countries and full international numbers", () => {
    expect(toE164("64", "021 123 4567")).toEqual({ ok: true, value: "+64211234567" });
    expect(toE164("61", "+44 7700 900123")).toEqual({ ok: true, value: "+447700900123" });
  });
  it("splits numbers back for the picker", () => {
    expect(fromE164("+61412345678")).toEqual({ code: "61", local: "0412345678" });
    expect(fromE164("+977981234567")).toEqual({ code: "977", local: "981234567" });
  });
});

describe("probation", () => {
  it("ends the day before the same date", () => {
    expect(probationEnd("2026-12-09", 3)).toBe("2027-03-08");
    expect(probationEnd("2026-08-31", 6)).toBe("2027-02-27");
  });
});

describe("reporting lines", () => {
  const m = new Map<string, string | null>([
    ["a", null],
    ["b", "a"],
    ["c", "b"],
  ]);
  it("blocks self, duplicates and loops", () => {
    expect(managerError("a", "a", null, m)).toMatch(/themselves/);
    expect(managerError("c", "b", "b", m)).toMatch(/different/);
    expect(managerError("a", "c", null, m)).toMatch(/circular/);
    expect(managerError("c", "a", "b", m)).toBeNull();
  });
});

describe("profile tabs", () => {
  it("adapts to the person type and modules", () => {
    expect(tabsFor("employee", { payroll: true, forms: true }).map((t) => t.key)).toEqual(["personal", "employment", "pay", "availability", "access", "payroll", "documents"]);
    expect(tabsFor("student", { payroll: true, forms: false }).map((t) => t.label)).toEqual(["Personal", "Employment", "Availability", "Clock-In & Access", "Documents"]);
    expect(tabsFor("visitor", { payroll: true, forms: true }).map((t) => t.key)).toEqual(["personal", "access", "documents"]);
  });
});
