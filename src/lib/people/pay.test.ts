import { describe, expect, it } from "vitest";
import { EMPTY_CONDITIONS, parseConditions, payChecks, withDefaults } from "./pay";

const form = (o: Record<string, string>) => (k: string) => o[k] ?? "";

describe("parseConditions", () => {
  it("reads a full set of conditions", () => {
    const { value, errors } = parseConditions(
      form({
        instrument: "award",
        awardName: "Cleaning Services Award 2020",
        classification: "Level 2",
        awardEffective: "2026-07-01",
        casualLoading: "25",
        weeklyHours: "38",
        daysPerWeek: "5",
        hoursPattern: "fixed",
        paySchedule: "weekly",
      }),
      0,
    );
    expect(errors).toEqual({});
    expect(value).toMatchObject({ instrument: "award", casualLoading: 25, weeklyHours: 38, hoursPattern: "fixed", paySchedule: "weekly" });
  });
  it("falls back to safe values for unknown choices", () => {
    expect(parseConditions(form({ instrument: "x", rateType: "y", hoursPattern: "z", paySchedule: "q" }), 0).value).toMatchObject({
      instrument: "award_free",
      rateType: "hourly",
      hoursPattern: "variable",
      paySchedule: "fortnightly",
    });
  });
  it("rejects out-of-range numbers and bad dates", () => {
    const { errors } = parseConditions(form({ casualLoading: "150", weeklyHours: "-1", daysPerWeek: "9", awardEffective: "soon" }), 0);
    expect(Object.keys(errors).sort()).toEqual(["awardEffective", "casualLoading", "daysPerWeek", "weeklyHours"]);
  });
  it("keeps allowance rows, drops empty ones and flags incomplete ones", () => {
    const ok = parseConditions(form({ "al.0.name": "Vehicle", "al.0.amount": "0.95", "al.0.frequency": "km", "al.0.taxable": "on", "al.1.name": "", "al.1.amount": "" }), 2);
    expect(ok.errors).toEqual({});
    expect(ok.value.allowances).toEqual([{ name: "Vehicle", amount: 0.95, frequency: "km", taxable: true, from: "", until: "" }]);
    const bad = parseConditions(form({ "al.0.name": "Meal", "al.0.amount": "", "al.1.amount": "5", "al.2.name": "X", "al.2.amount": "1", "al.2.from": "2026-02-01", "al.2.until": "2026-01-01" }), 3);
    expect(Object.keys(bad.errors).sort()).toEqual(["al.0.amount", "al.1.name", "al.2.until"]);
  });
});

describe("payChecks", () => {
  const base = withDefaults(null);
  it("is validated for a complete award-free person", () => {
    expect(payChecks({ hourlyRate: 30, employmentType: "full_time", conditions: base }).status).toBe("validated");
  });
  it("needs action without a base rate", () => {
    const r = payChecks({ hourlyRate: null, employmentType: "full_time", conditions: base });
    expect(r.status).toBe("action_required");
  });
  it("warns about a casual with no loading and a loading on a non-casual", () => {
    expect(payChecks({ hourlyRate: 30, employmentType: "casual", conditions: base }).status).toBe("warning");
    expect(payChecks({ hourlyRate: 30, employmentType: "full_time", conditions: { ...base, casualLoading: 25 } }).status).toBe("warning");
  });
  it("is pending review, never validated, when an award applies", () => {
    const c = { ...base, instrument: "award" as const, awardName: "MA000022", classification: "L2", awardEffective: "2026-07-01" };
    const r = payChecks({ hourlyRate: 30, employmentType: "full_time", conditions: c });
    expect(r.status).toBe("pending_review");
    expect(r.checks.some((x) => x.text.includes("not a compliance guarantee"))).toBe(true);
  });
  it("warns on missing award details and impossible daily hours", () => {
    expect(payChecks({ hourlyRate: 30, employmentType: "full_time", conditions: { ...base, instrument: "award" } }).status).toBe("warning");
    expect(payChecks({ hourlyRate: 30, employmentType: "full_time", conditions: { ...base, weeklyHours: 60, daysPerWeek: 4 } }).status).toBe("warning");
  });
  it("starts from empty defaults", () => {
    expect(EMPTY_CONDITIONS.allowances).toEqual([]);
    expect(withDefaults({ costCentre: "A" }).costCentre).toBe("A");
  });
});

describe("flattenConditions", () => {
  it("makes one readable value per field", async () => {
    const { flattenConditions } = await import("./pay");
    const flat = flattenConditions({
      ...withDefaults(null),
      instrument: "award",
      casualLoading: 25,
      allowances: [{ name: "Vehicle", amount: 0.95, frequency: "km", taxable: true, from: "", until: "" }],
    });
    expect(flat).toMatchObject({ payInstrument: "Modern Award", payCasualLoading: 25, payAward: null, payAllowances: "Vehicle $0.95 per km" });
  });
});
