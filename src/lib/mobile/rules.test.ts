import { describe, expect, it } from "vitest";
import { appStatus, availableMobileModules, DEFAULT_MOBILE, effectiveModules, mobileDefaults, normalisePolicy, outsidePolicy } from "./rules";

describe("mobile access rules", () => {
  it("geofence needs GPS", () => {
    const p = normalisePolicy({ in: { gps: false, geofence: true, photo: false, offline: false }, out: DEFAULT_MOBILE.policy.out, breaks: true });
    expect(p.in.geofence).toBe(false);
    expect(p.out.geofence).toBe(true);
  });

  it("merges stored defaults over the built-in ones", () => {
    const d = mobileDefaults({ policy: { in: { gps: true, geofence: true, photo: true, offline: false } } as never });
    expect(d.policy.in.photo).toBe(true);
    expect(d.policy.breaks).toBe(true);
    expect(d.modules).toContain("clock");
    expect(outsidePolicy({ restrictToRadius: true })).toBe("prevent");
    expect(outsidePolicy({ restrictToRadius: true, outsidePolicy: "warn" })).toBe("warn");
  });

  it("offers only modules in the plan and suited to the person type", () => {
    expect(availableMobileModules("nfc", "employee")).not.toContain("forms");
    expect(availableMobileModules("zkteco", "employee")).toContain("forms");
    expect(availableMobileModules("zkteco", "volunteer")).not.toContain("leave");
    expect(effectiveModules(availableMobileModules("zkteco", "employee"), DEFAULT_MOBILE, ["leave", "nfc-tags"])).toEqual(["leave"]);
  });

  it("derives the app status from the real account state", () => {
    const base = { mobileAccess: true, hasLogin: false, systemAccessDate: null, today: "2026-12-05", invite: null, now: new Date("2026-12-05T00:00:00Z") };
    expect(appStatus(base)).toBe("not_invited");
    expect(appStatus({ ...base, mobileAccess: false, hasLogin: true })).toBe("access_disabled");
    expect(appStatus({ ...base, hasLogin: true, systemAccessDate: "2026-12-10" })).toBe("pending_access");
    const invite = { expiresAt: new Date("2026-12-04T00:00:00Z"), acceptedAt: null, revokedAt: null, deliveryFailed: false };
    expect(appStatus({ ...base, invite })).toBe("invitation_expired");
    expect(appStatus({ ...base, invite: { ...invite, expiresAt: new Date("2026-12-09T00:00:00Z") } })).toBe("invitation_sent");
    expect(appStatus({ ...base, invite: { ...invite, deliveryFailed: true } })).toBe("delivery_failed");
  });
});
