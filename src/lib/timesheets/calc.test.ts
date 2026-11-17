import { describe, expect, it } from "vitest";
import { calcTimesheet, type TsPunch } from "@/lib/timesheets/calc";

const tz = "Australia/Sydney";
// Sydney is UTC+11 in November.
const at = (ymd: string, hm: string) => new Date(`${ymd}T${hm}:00+11:00`);
let n = 0;
const punch = (ymd: string, hm: string, type: string, extra: Partial<TsPunch> = {}): TsPunch => ({
  id: `p${++n}`,
  punchedAt: at(ymd, hm),
  type,
  verifyMode: "face",
  source: "terminal",
  withinGeofence: null,
  reviewedAt: null,
  voidedAt: null,
  ...extra,
});
const shift = (ymd: string, from: string, to: string, breakMinutes = 30) => ({ startsAt: at(ymd, from), endsAt: at(ymd, to), breakMinutes });

describe("calcTimesheet", () => {
  it("deducts the rostered break when none was punched", () => {
    const r = calcTimesheet({ punches: [punch("2026-11-03", "08:00", "in"), punch("2026-11-03", "16:30", "out")], shifts: [shift("2026-11-03", "08:00", "16:30")], today: "2026-11-17", tz });
    expect(r.worked).toBe(8);
    expect(r.rostered).toBe(8);
    expect(r.overtime).toBe(0);
    expect(r.days[0].autoBreak).toBe(true);
  });

  it("uses punched breaks instead of the rostered one", () => {
    const r = calcTimesheet({
      punches: [punch("2026-11-03", "08:00", "in"), punch("2026-11-03", "12:00", "break_start"), punch("2026-11-03", "12:45", "break_end"), punch("2026-11-03", "17:00", "out")],
      shifts: [shift("2026-11-03", "08:00", "16:30")],
      today: "2026-11-17",
      tz,
    });
    expect(r.worked).toBe(8.25);
    expect(r.ordinary).toBe(8);
    expect(r.overtime).toBe(0.25);
    expect(r.variance).toBe(0.25);
  });

  it("counts early arrivals from the rostered start and ignores overtime under 15 minutes", () => {
    const r = calcTimesheet({ punches: [punch("2026-11-03", "07:52", "in"), punch("2026-11-03", "16:40", "out")], shifts: [shift("2026-11-03", "08:00", "16:30")], today: "2026-11-17", tz });
    expect(r.worked).toBe(8);
    expect(r.overtime).toBe(0);
  });

  it("compares an open period against shifts rostered so far", () => {
    const r = calcTimesheet({
      punches: [punch("2026-11-16", "08:00", "in"), punch("2026-11-16", "16:30", "out")],
      shifts: [shift("2026-11-16", "08:00", "16:30"), shift("2026-11-18", "08:00", "16:30")],
      today: "2026-11-17",
      tz,
    });
    expect(r.rostered).toBe(16);
    expect(r.variance).toBe(0);
  });

  it("flags a forgotten clock-out and counts no hours for it", () => {
    const r = calcTimesheet({ punches: [punch("2026-11-04", "08:57", "in")], shifts: [shift("2026-11-04", "09:00", "17:00")], today: "2026-11-17", tz });
    expect(r.worked).toBe(0);
    expect(r.exceptions).toEqual([{ kind: "missing_out", day: "2026-11-04", punchId: expect.any(String) }]);
  });

  it("treats today's open clock-in as in progress, not an exception", () => {
    const r = calcTimesheet({ punches: [punch("2026-11-17", "08:00", "in")], shifts: [], today: "2026-11-17", tz });
    expect(r.exceptions).toHaveLength(0);
    expect(r.inProgress).toBe(true);
  });

  it("ignores voided punches and groups unreviewed weak verification", () => {
    const r = calcTimesheet({
      punches: [
        punch("2026-11-05", "08:00", "in", { verifyMode: "card" }),
        punch("2026-11-05", "09:00", "out", { voidedAt: new Date() }),
        punch("2026-11-05", "16:30", "out", { verifyMode: "card", reviewedAt: new Date() }),
      ],
      shifts: [],
      today: "2026-11-17",
      tz,
    });
    expect(r.worked).toBe(8.5);
    expect(r.ordinary).toBe(7.6);
    expect(r.exceptions).toEqual([{ kind: "weak_verification", punchIds: [expect.any(String)] }]);
  });

  it("applies workspace rules: rounding, no early snap, unrostered ordinary hours", () => {
    const rules = { roundingMin: 15, earlyStartMin: 0, autoBreakAfterH: 5, dailyOrdinaryH: 8, minOvertimeMin: 0 };
    // 07:53 rounds to 08:00 and 16:38 to 16:45 → 8.75 h, less no break (unrostered) → 8 ordinary + 0.75 overtime
    const r = calcTimesheet({ punches: [punch("2026-11-07", "07:53", "in"), punch("2026-11-07", "16:38", "out")], shifts: [], today: "2026-11-17", tz, rules });
    expect(r.worked).toBe(8.75);
    expect(r.ordinary).toBe(8);
    expect(r.overtime).toBe(0.75);
  });

  it("flags a clock-out with no clock-in", () => {
    const r = calcTimesheet({ punches: [punch("2026-11-06", "17:00", "out")], shifts: [], today: "2026-11-17", tz });
    expect(r.exceptions[0].kind).toBe("missing_in");
  });
});
