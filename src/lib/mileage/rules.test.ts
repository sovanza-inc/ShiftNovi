import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, decisionError, isDuplicateTrip, kmText, parseSettings, parseTrip, reimbursementCents, tripAlerts, tripTotals, withSettings } from "./rules";

const ok = { date: "2026-12-01", fromPlace: " Head Office ", toPlace: "Parramatta", purpose: "Site visit", vehicleType: "personal", registration: "abc 12d", km: "42.5", odoStart: "", odoEnd: "" };

describe("parseTrip", () => {
  it("accepts a trip and cleans the text", () => {
    expect(parseTrip(ok, "2026-12-10")).toEqual({
      value: {
        date: "2026-12-01",
        fromPlace: "Head Office",
        toPlace: "Parramatta",
        purpose: "Site visit",
        vehicleType: "personal",
        registration: "ABC 12D",
        tenthKm: 425,
        odoStart: null,
        odoEnd: null,
      },
    });
  });
  it("works out the distance from the odometer when none is typed", () => {
    const r = parseTrip({ ...ok, km: "", odoStart: "10000", odoEnd: "10042" }, "2026-12-10");
    expect(r).toMatchObject({ value: { tenthKm: 420, odoStart: 10000, odoEnd: 10042 } });
  });
  it("needs either kilometres or both odometer readings", () => {
    expect(parseTrip({ ...ok, km: "" }, "2026-12-10")).toHaveProperty("errors.km");
    expect(parseTrip({ ...ok, km: "", odoStart: "100" }, "2026-12-10")).toHaveProperty("errors.odoEnd");
  });
  it("refuses bad distances and odometers", () => {
    for (const km of ["0", "-3", "abc", "2000.1", "1.23"]) expect(parseTrip({ ...ok, km }, "2026-12-10")).toHaveProperty("errors.km");
    expect(parseTrip({ ...ok, odoStart: "200", odoEnd: "100" }, "2026-12-10")).toHaveProperty("errors.odoEnd");
    expect(parseTrip({ ...ok, odoStart: "1.5", odoEnd: "20" }, "2026-12-10")).toHaveProperty("errors.odoStart");
  });
  it("refuses future and very old dates, and short text", () => {
    expect(parseTrip({ ...ok, date: "2026-12-11" }, "2026-12-10")).toHaveProperty("errors.date");
    expect(parseTrip({ ...ok, date: "2025-01-01" }, "2026-12-10")).toHaveProperty("errors.date");
    const e = (parseTrip({ ...ok, fromPlace: "x", purpose: "y" }, "2026-12-10") as { errors: object }).errors;
    expect(Object.keys(e).sort()).toEqual(["fromPlace", "purpose"]);
  });
  it("checks the registration", () => {
    expect(parseTrip({ ...ok, registration: "ABC!!" }, "2026-12-10")).toHaveProperty("errors.registration");
  });
});

describe("reimbursement", () => {
  it("pays personal vehicles by the rate and company vehicles nothing", () => {
    expect(reimbursementCents(425, 88, "personal")).toBe(3740);
    expect(reimbursementCents(425, 88, "company")).toBe(0);
    expect(reimbursementCents(1, 88, "personal")).toBe(9);
  });
  it("formats kilometres", () => {
    expect(kmText(425)).toBe("42.5 km");
    expect(kmText(1000)).toBe("100 km");
  });
});

describe("isDuplicateTrip", () => {
  const base = { employeeId: "e1", date: "2026-12-01", tenthKm: 425, fromPlace: "Head Office", toPlace: "Parramatta" };
  it("matches the same trip unless rejected or withdrawn, ignoring case", () => {
    expect(isDuplicateTrip(base, [{ ...base, fromPlace: "head office", status: "approved" }])).toBe(true);
    expect(isDuplicateTrip(base, [{ ...base, status: "correction_requested" }])).toBe(true);
    expect(isDuplicateTrip(base, [{ ...base, status: "rejected" }])).toBe(false);
    expect(isDuplicateTrip(base, [{ ...base, status: "withdrawn" }])).toBe(false);
    expect(isDuplicateTrip(base, [{ ...base, toPlace: "Penrith", status: "approved" }])).toBe(false);
  });
});

describe("tripAlerts", () => {
  const s = DEFAULT_SETTINGS;
  const t = { date: "2026-12-01", tenthKm: 425, odoStart: null, odoEnd: null, photos: 1 };
  it("is quiet for a normal trip", () => {
    expect(tripAlerts(t, [], s)).toEqual([]);
  });
  it("flags long trips, odometer mismatches and big days", () => {
    expect(tripAlerts({ ...t, tenthKm: 3500 }, [], s).some((a) => a.text.includes("Longer than"))).toBe(true);
    expect(tripAlerts({ ...t, odoStart: 100, odoEnd: 200 }, [], s).some((a) => a.text.includes("odometer"))).toBe(true);
    expect(tripAlerts({ ...t, tenthKm: 2500 }, [{ date: "2026-12-01", tenthKm: 2500 }], s).some((a) => a.text.includes("in total"))).toBe(true);
  });
  it("flags a trip far above the person's usual", () => {
    const others = [1, 2, 3].map(() => ({ date: "2026-11-01", tenthKm: 200 }));
    expect(tripAlerts({ ...t, tenthKm: 1500 }, others, s).some((a) => a.text.includes("usual trip"))).toBe(true);
  });
  it("notes a missing photo only when photos are required", () => {
    expect(tripAlerts({ ...t, photos: 0 }, [], s)).toEqual([]);
    expect(tripAlerts({ ...t, photos: 0 }, [], { ...s, photoRequired: true }).some((a) => a.text.includes("photo"))).toBe(true);
  });
});

describe("totals, decisions and settings", () => {
  it("totals by status", () => {
    const r = tripTotals([
      { status: "approved", tenthKm: 100, amountCents: 880 },
      { status: "approved", tenthKm: 50, amountCents: 440 },
      { status: "withdrawn", tenthKm: 999, amountCents: 9999 },
    ]);
    expect(r.approved).toEqual({ count: 2, tenthKm: 150, cents: 1320 });
  });
  it("needs a reason unless approving", () => {
    expect(decisionError("rejected", "")).not.toBeNull();
    expect(decisionError("correction_requested", "Add the photo")).toBeNull();
    expect(decisionError("approved", "")).toBeNull();
  });
  it("checks settings", () => {
    expect(parseSettings({ ratePerKm: "88", photoRequired: true, longTripKm: "300" })).toEqual({ value: { ratePerKm: 88, photoRequired: true, longTripKm: 300 } });
    for (const ratePerKm of ["", "0", "-1", "abc", "501", "88.123"]) expect(parseSettings({ ratePerKm, photoRequired: false, longTripKm: "300" })).toHaveProperty("errors.ratePerKm");
    expect(parseSettings({ ratePerKm: "88", photoRequired: false, longTripKm: "5" })).toHaveProperty("errors.longTripKm");
    expect(withSettings({ photoRequired: true })).toEqual({ ...DEFAULT_SETTINGS, photoRequired: true });
  });
});
