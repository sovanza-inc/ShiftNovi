import { describe, expect, it } from "vitest";
import { absences, lateArrivals, matchShifts, type ShiftRef } from "./shift-attendance";

const at = (hm: string, day = "2026-12-01") => new Date(`${day}T${hm}:00Z`);
const shift = (id: string, start: string, end: string, employeeId = "e1", day = "2026-12-01"): ShiftRef => ({ id, employeeId, siteId: "s1", startsAt: at(start, day), endsAt: at(end, day) });

describe("lateArrivals", () => {
  const s = [shift("a", "09:00", "17:00")];
  it("ignores arrivals inside the grace period", () => {
    expect(lateArrivals(s, [{ employeeId: "e1", punchedAt: at("09:05") }])).toEqual([]);
  });
  it("reports whole minutes late beyond the grace period", () => {
    const r = lateArrivals(s, [{ employeeId: "e1", punchedAt: at("09:17") }]);
    expect(r).toHaveLength(1);
    expect(r[0].minutesLate).toBe(17);
  });
  it("treats an early clock-in as on time", () => {
    expect(lateArrivals(s, [{ employeeId: "e1", punchedAt: at("08:15") }])).toEqual([]);
  });
  it("does not count someone else's clock-in", () => {
    expect(lateArrivals(s, [{ employeeId: "e2", punchedAt: at("09:30") }])).toEqual([]);
  });
});

describe("matchShifts", () => {
  it("uses each clock-in for one shift only", () => {
    const m = matchShifts([shift("a", "08:00", "12:00"), shift("b", "12:00", "16:00")], [{ employeeId: "e1", punchedAt: at("08:00") }]);
    expect(m.map((x) => x.firstIn !== null)).toEqual([true, false]);
  });
});

describe("absences", () => {
  const s = [shift("a", "09:00", "17:00")];
  const now = at("20:00");
  it("flags an ended shift with no clock-in", () => {
    expect(absences(s, [], [], now, "UTC")).toHaveLength(1);
  });
  it("skips a shift that has not ended yet", () => {
    expect(absences(s, [], [], at("12:00"), "UTC")).toEqual([]);
  });
  it("skips a shift the person clocked into", () => {
    expect(absences(s, [{ employeeId: "e1", punchedAt: at("09:02") }], [], now, "UTC")).toEqual([]);
  });
  it("skips a day covered by approved leave", () => {
    expect(absences(s, [], [{ employeeId: "e1", startDate: "2026-11-30", endDate: "2026-12-02" }], now, "UTC")).toEqual([]);
  });
  it("still flags leave that belongs to someone else", () => {
    expect(absences(s, [], [{ employeeId: "e2", startDate: "2026-12-01", endDate: "2026-12-01" }], now, "UTC")).toHaveLength(1);
  });
});
