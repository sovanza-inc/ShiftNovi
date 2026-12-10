import { describe, expect, it } from "vitest";
import { canCancel, canCheckIn, canCheckOut, parseVisitor, visitLength, visitorTotals } from "./rules";

const ID = "00000000-0000-0000-0000-000000000001";
const ok = { name: "  Jo   Smith ", company: " ACME ", phone: "0412 345 678", purpose: "Fire safety inspection", expectedDate: "2026-12-11", hostId: ID, siteId: "" };

describe("parseVisitor", () => {
  it("accepts a visitor and cleans the text", () => {
    expect(parseVisitor(ok, "2026-12-11")).toEqual({ value: { name: "Jo Smith", company: "ACME", phone: "0412 345 678", purpose: "Fire safety inspection", expectedDate: "2026-12-11", hostId: ID, siteId: null } });
  });
  it("needs a name, a purpose and a date that isn't past", () => {
    const e = (parseVisitor({ ...ok, name: "J", purpose: "x", expectedDate: "2026-12-10" }, "2026-12-11") as { errors: object }).errors;
    expect(Object.keys(e).sort()).toEqual(["expectedDate", "name", "purpose"]);
  });
  it("checks the phone, host and site", () => {
    expect(parseVisitor({ ...ok, phone: "call me" }, "2026-12-11")).toHaveProperty("errors.phone");
    expect(parseVisitor({ ...ok, hostId: "nope" }, "2026-12-11")).toHaveProperty("errors.hostId");
    expect(parseVisitor({ ...ok, siteId: "nope" }, "2026-12-11")).toHaveProperty("errors.siteId");
    expect(parseVisitor({ ...ok, phone: "", company: "", hostId: "" }, "2026-12-11")).toHaveProperty("value");
  });
});

describe("transitions and times", () => {
  it("only lets an expected visitor check in or be cancelled, and an on-site visitor check out", () => {
    expect([canCheckIn("expected"), canCheckIn("checked_in"), canCheckIn("cancelled")]).toEqual([true, false, false]);
    expect([canCheckOut("checked_in"), canCheckOut("expected"), canCheckOut("checked_out")]).toEqual([true, false, false]);
    expect([canCancel("expected"), canCancel("checked_in")]).toEqual([true, false]);
  });
  it("formats a visit length", () => {
    const a = new Date("2026-12-11T09:00:00Z");
    expect(visitLength(a, new Date("2026-12-11T09:25:00Z"))).toBe("25 min");
    expect(visitLength(a, new Date("2026-12-11T10:05:00Z"))).toBe("1 h 5 min");
    expect(visitLength(a, null)).toBe("");
    expect(visitLength(a, new Date("2026-12-11T08:00:00Z"))).toBe("");
  });
  it("counts who is on site and who is expected today", () => {
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const t = visitorTotals(
      [
        { status: "checked_in", expectedDate: "2026-12-11", checkedInAt: new Date("2026-12-11T09:00:00Z") },
        { status: "checked_out", expectedDate: "2026-12-11", checkedInAt: new Date("2026-12-11T08:00:00Z") },
        { status: "expected", expectedDate: "2026-12-11", checkedInAt: null },
        { status: "expected", expectedDate: "2026-12-12", checkedInAt: null },
      ],
      "2026-12-11",
      day,
    );
    expect(t).toEqual({ onSite: 1, expectedToday: 1, visitedToday: 2 });
  });
});
