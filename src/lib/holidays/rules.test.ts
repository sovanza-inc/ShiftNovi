import { describe, expect, it } from "vitest";
import { appliesTo, easterSunday, holidayError, holidaysOn, nationalHolidays } from "./rules";

describe("easterSunday", () => {
  it("matches known dates", () => {
    const d = (y: number) => easterSunday(y).toISOString().slice(0, 10);
    expect(d(2024)).toBe("2024-03-31");
    expect(d(2025)).toBe("2025-04-20");
    expect(d(2026)).toBe("2026-04-05");
    expect(d(2027)).toBe("2027-03-28");
  });
});

describe("nationalHolidays", () => {
  it("lists seven holidays in date order, with Good Friday and Easter Monday from Easter", () => {
    const h = nationalHolidays(2026);
    expect(h).toHaveLength(7);
    expect(h.map((x) => x.date)).toEqual([...h.map((x) => x.date)].sort());
    expect(h.find((x) => x.name === "Good Friday")?.date).toBe("2026-04-03");
    expect(h.find((x) => x.name === "Easter Monday")?.date).toBe("2026-04-06");
    expect(h.every((x) => x.region === "national")).toBe(true);
  });
});

describe("appliesTo and holidaysOn", () => {
  const list = [
    { date: "2026-12-25", name: "Christmas Day", region: "national" },
    { date: "2026-11-03", name: "Melbourne Cup Day", region: "VIC" },
    { date: "2026-11-03", name: "Other", region: "NSW" },
  ];
  it("gives a site national holidays plus its own state's", () => {
    expect(appliesTo(list[0], null)).toBe(true);
    expect(appliesTo(list[1], null)).toBe(false);
    expect(holidaysOn(list, "2026-11-03", "VIC").map((h) => h.name)).toEqual(["Melbourne Cup Day"]);
    expect(holidaysOn(list, "2026-11-03", null)).toEqual([]);
    expect(holidaysOn(list, "2026-12-25", "QLD")).toHaveLength(1);
  });
});

describe("holidayError", () => {
  it("accepts a good entry and explains bad ones", () => {
    expect(holidayError({ date: "2026-12-25", name: "Christmas Day", region: "national" })).toBeNull();
    expect(holidayError({ date: "2026-02-30", name: "Nope", region: "national" })).toMatch(/date/);
    expect(holidayError({ date: "2026-12-25", name: "X", region: "national" })).toMatch(/name/);
    expect(holidayError({ date: "2026-12-25", name: "Fine", region: "XX" })).toMatch(/where/);
  });
});
