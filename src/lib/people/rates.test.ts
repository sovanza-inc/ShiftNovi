import { describe, expect, it } from "vitest";
import { BASELINE_DATE, describeChanges, periodsBetween, rateOn, retrospectiveImpact, validateEffective } from "./rates";

const ch = [
  { effectiveFrom: BASELINE_DATE, hourlyRate: 30 },
  { effectiveFrom: "2027-01-01", hourlyRate: 32 },
];

describe("rateOn", () => {
  it("applies the rate in force on the day worked (the spec's $30 then $32 example)", () => {
    expect(rateOn(ch, "2026-12-31")).toBe(30);
    expect(rateOn(ch, "2027-01-01")).toBe(32);
    expect(rateOn(ch, "2027-06-01")).toBe(32);
  });
  it("is null with no history", () => {
    expect(rateOn([], "2026-12-31")).toBeNull();
  });
});

describe("validateEffective", () => {
  it("accepts today, a near future and a recent past date", () => {
    for (const d of ["2026-12-11", "2027-03-01", "2026-06-01"]) expect(validateEffective(d, "2026-12-11")).toBeNull();
  });
  it("rejects invalid, far-future and far-past dates", () => {
    expect(validateEffective("2026-02-30", "2026-12-11")).not.toBeNull();
    expect(validateEffective("", "2026-12-11")).not.toBeNull();
    expect(validateEffective("2030-01-01", "2026-12-11")).toContain("two years");
    expect(validateEffective("2020-01-01", "2026-12-11")).toContain("three years");
  });
});

describe("describeChanges", () => {
  it("marks the current and scheduled changes, newest first", () => {
    const d = describeChanges(ch, "2026-12-11");
    expect(d.map((x) => x.status)).toEqual(["scheduled", "current"]);
    expect(describeChanges(ch, "2027-02-01").map((x) => x.status)).toEqual(["current", "past"]);
  });
});

describe("periodsBetween", () => {
  it("lists the fortnightly periods overlapping a range", () => {
    expect(periodsBetween("2026-12-07", 14, "2026-11-25", "2026-12-11")).toEqual(["2026-11-23", "2026-12-07"]);
    expect(periodsBetween("2026-12-07", 14, "2026-12-08", "2026-12-08")).toEqual(["2026-12-07"]);
    expect(periodsBetween("2026-12-07", 14, "2026-12-12", "2026-12-11")).toEqual([]);
  });
});

describe("retrospectiveImpact", () => {
  const base = { today: "2026-12-11", anchor: "2026-12-07", days: 14 };
  it("flags approved and exported periods a past-dated change touches", () => {
    const r = retrospectiveImpact({ ...base, effectiveFrom: "2026-11-25", approvedPeriods: ["2026-11-23", "2026-10-26"], exportedPeriods: ["2026-12-07"] });
    expect(r).toEqual({ approved: ["2026-11-23"], exported: ["2026-12-07"] });
  });
  it("flags nothing for a change from today or later", () => {
    expect(retrospectiveImpact({ ...base, effectiveFrom: "2026-12-11", approvedPeriods: ["2026-12-07"], exportedPeriods: ["2026-12-07"] })).toEqual({ approved: [], exported: [] });
  });
});
