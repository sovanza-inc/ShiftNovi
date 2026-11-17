import { describe, expect, it } from "vitest";
import { clockState, distanceM, geofenceCheck } from "@/lib/attendance/clock";

const headOffice = { lat: -33.8734, lng: 151.2093, radiusM: 150 };

describe("geofence", () => {
  it("measures distance in metres", () => {
    // ~111 m per 0.001° of latitude
    expect(Math.round(distanceM({ lat: -33.8734, lng: 151.2093 }, { lat: -33.8744, lng: 151.2093 }))).toBe(111);
  });

  it("accepts a reading inside the radius", () => {
    expect(geofenceCheck({ lat: -33.8737, lng: 151.209, accuracy: 12 }, headOffice)).toEqual({ distance: 43, inside: true, tooVague: false });
  });

  it("refuses a reading 600 m away", () => {
    const r = geofenceCheck({ lat: -33.8788, lng: 151.2093, accuracy: 10 }, headOffice);
    expect(r.inside).toBe(false);
    expect(r.distance).toBeGreaterThan(590);
  });

  it("refuses readings too vague to prove anything", () => {
    expect(geofenceCheck({ lat: -33.8734, lng: 151.2093, accuracy: 900 }, headOffice)).toMatchObject({ inside: false, tooVague: true });
  });
});

describe("clockState", () => {
  it("walks through a normal day", () => {
    expect(clockState([])).toEqual({ state: "off", actions: ["in"] });
    expect(clockState([{ type: "in" }]).actions).toEqual(["break_start", "out"]);
    expect(clockState([{ type: "in" }, { type: "break_start" }])).toEqual({ state: "on_break", actions: ["break_end", "out"] });
    expect(clockState([{ type: "in" }, { type: "break_start" }, { type: "break_end" }]).state).toBe("working");
    expect(clockState([{ type: "in" }, { type: "out" }]).state).toBe("off");
  });
});
