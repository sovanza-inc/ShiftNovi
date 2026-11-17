import { describe, expect, it } from "vitest";
import { leaveHours, leaveRange } from "@/lib/leave/calc";

const tz = "Australia/Sydney";
const shift = (id: string, ymd: string, from = "08:00", to = "16:00", breakMinutes = 30) => ({
  id,
  startsAt: new Date(`${ymd}T${from}:00+11:00`),
  endsAt: new Date(`${ymd}T${to}:00+11:00`),
  breakMinutes,
});

describe("leaveHours", () => {
  it("uses rostered hours and lists the affected shifts", () => {
    const r = leaveHours({ start: "2026-11-23", end: "2026-11-25", shifts: [shift("a", "2026-11-23"), shift("b", "2026-11-24"), shift("c", "2026-11-26")], tz });
    // 7.5 + 7.5 rostered, Wednesday unrostered weekday = 7.6
    expect(r.hours).toBe(22.6);
    expect(r.workingDays).toBe(3);
    expect(r.affectedShiftIds).toEqual(["a", "b"]);
  });

  it("doesn't charge unrostered weekends", () => {
    const r = leaveHours({ start: "2026-11-27", end: "2026-11-30", shifts: [], tz });
    expect(r.hours).toBe(15.2);
    expect(r.workingDays).toBe(2);
  });

  it("charges a rostered Saturday", () => {
    const r = leaveHours({ start: "2026-11-28", end: "2026-11-28", shifts: [shift("s", "2026-11-28", "07:00", "15:00")], tz });
    expect(r.hours).toBe(7.5);
  });

  it("caps a part day at the day's hours", () => {
    expect(leaveHours({ start: "2026-11-23", end: "2026-11-23", partDayHours: 4, shifts: [shift("a", "2026-11-23")], tz }).hours).toBe(4);
    expect(leaveHours({ start: "2026-11-23", end: "2026-11-23", partDayHours: 12, shifts: [shift("a", "2026-11-23")], tz }).hours).toBe(7.5);
  });
});

describe("leaveRange", () => {
  it("formats ranges compactly", () => {
    expect(leaveRange("2026-11-10", "2026-11-12")).toBe("10–12 Nov");
    expect(leaveRange("2026-11-09", "2026-11-09")).toBe("9 Nov");
    expect(leaveRange("2026-11-30", "2026-12-02", true)).toBe("30 Nov – 2 Dec 2026");
  });
});
