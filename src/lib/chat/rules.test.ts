import { describe, expect, it } from "vitest";
import { canSend, canStartDirect, DEFAULT_POLICY, directKey, isUnread, parseAnnouncement, parseAudience, parseBody, parsePolicy, preview, teamKey, withPolicy } from "./rules";

describe("who may message whom", () => {
  it("lets managers and admins message anyone", () => {
    for (const s of ["manager", "admin"] as const) for (const t of ["employee", "manager", "admin"] as const) expect(canStartDirect({ staffDirect: "off", teamChat: false }, s, t)).toBe(true);
  });
  it("limits staff by the policy", () => {
    expect(canStartDirect({ staffDirect: "off", teamChat: true }, "employee", "manager")).toBe(false);
    expect(canStartDirect({ staffDirect: "managers", teamChat: true }, "employee", "manager")).toBe(true);
    expect(canStartDirect({ staffDirect: "managers", teamChat: true }, "employee", "admin")).toBe(true);
    expect(canStartDirect({ staffDirect: "managers", teamChat: true }, "employee", "employee")).toBe(false);
    expect(canStartDirect({ staffDirect: "anyone", teamChat: true }, "employee", "employee")).toBe(true);
  });
  it("never lets anyone reply to an announcement", () => {
    for (const r of ["admin", "manager", "employee"] as const) expect(canSend("announcement", r, DEFAULT_POLICY)).toBe(false);
  });
  it("applies the policy to staff sending in direct and team conversations", () => {
    expect(canSend("direct", "employee", { staffDirect: "off", teamChat: true })).toBe(false);
    expect(canSend("direct", "employee", DEFAULT_POLICY)).toBe(true);
    expect(canSend("team", "employee", { staffDirect: "managers", teamChat: false })).toBe(false);
    expect(canSend("team", "employee", DEFAULT_POLICY)).toBe(true);
    expect(canSend("team", "manager", { staffDirect: "off", teamChat: false })).toBe(true);
  });
});

describe("keys", () => {
  it("is the same for a pair in either order", () => {
    expect(directKey("b", "a")).toBe(directKey("a", "b"));
    expect(directKey("a", "b")).not.toBe(directKey("a", "c"));
    expect(teamKey("x")).toBe("t:x");
  });
});

describe("parsing", () => {
  it("checks message bodies", () => {
    expect(parseBody("  hi  ")).toEqual({ value: "hi" });
    expect(parseBody("   ")).toHaveProperty("error");
    expect(parseBody("x".repeat(2001))).toHaveProperty("error");
  });
  it("checks announcements", () => {
    expect(parseAnnouncement({ title: " Roster  change ", body: "From Monday" })).toEqual({ value: { title: "Roster change", body: "From Monday" } });
    expect(parseAnnouncement({ title: "ab", body: "x" })).toHaveProperty("error");
    expect(parseAnnouncement({ title: "Hello", body: "" })).toHaveProperty("error");
  });
  it("reads the audience", () => {
    expect(parseAudience("all")).toEqual({ kind: "all" });
    expect(parseAudience("team:00000000-0000-0000-0000-000000000001")).toEqual({ kind: "team", teamId: "00000000-0000-0000-0000-000000000001" });
    expect(parseAudience("team:nope")).toBeNull();
    expect(parseAudience("")).toBeNull();
  });
  it("checks the policy", () => {
    expect(parsePolicy({ staffDirect: "anyone", teamChat: false })).toEqual({ staffDirect: "anyone", teamChat: false });
    expect(parsePolicy({ staffDirect: "nobody", teamChat: true })).toBeNull();
    expect(withPolicy({ teamChat: false })).toEqual({ staffDirect: "managers", teamChat: false });
  });
});

describe("previews and unread", () => {
  it("shortens a message to one line", () => {
    expect(preview("a\n\nb   c")).toBe("a b c");
    expect(preview("x".repeat(100), 10)).toBe("xxxxxxxxx…");
  });
  it("is unread when newer than the last read", () => {
    const t = new Date("2026-12-10T10:00:00Z");
    expect(isUnread(t, null)).toBe(true);
    expect(isUnread(t, new Date("2026-12-10T09:00:00Z"))).toBe(true);
    expect(isUnread(t, new Date("2026-12-10T10:00:00Z"))).toBe(false);
  });
});
