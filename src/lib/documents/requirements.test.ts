import { describe, expect, it } from "vitest";
import { appliesTo, blocking, matches, type DocFact, type Requirement, type ShiftFact, unmetRequirements } from "./requirements";

const wwcc: Requirement = {
  id: "r1",
  name: "Working with Children Check",
  categoryId: "cat-med",
  docType: "Working with Children Check",
  scope: "role",
  siteId: null,
  role: "Childcare",
  mode: "block",
};
const firstAid: Requirement = { id: "r2", name: "First aid", categoryId: "cat-qual", docType: null, scope: "all", siteId: null, role: null, mode: "warn" };
const siteOnly: Requirement = { id: "r3", name: "Site induction", categoryId: "cat-emp", docType: null, scope: "site", siteId: "site-a", role: null, mode: "block" };
const shift: ShiftFact = { siteId: "site-a", role: "Childcare", day: "2026-12-10" };
const doc = (o: Partial<DocFact>): DocFact => ({ categoryId: "cat-med", name: "WWCC", docType: "Working with Children Check", expiryDate: null, verification: "not_required", ...o });

describe("appliesTo", () => {
  it("applies only to the duties the requirement names", () => {
    expect(appliesTo(firstAid, shift)).toBe(true);
    expect(appliesTo(wwcc, shift)).toBe(true);
    expect(appliesTo(wwcc, { ...shift, role: "Cleaner" })).toBe(false);
    expect(appliesTo(wwcc, { ...shift, role: null })).toBe(false);
    expect(appliesTo(siteOnly, shift)).toBe(true);
    expect(appliesTo(siteOnly, { ...shift, siteId: "site-b" })).toBe(false);
  });
  it("matches roles case-insensitively and never matches an empty role", () => {
    expect(appliesTo(wwcc, { ...shift, role: "  childcare " })).toBe(true);
    expect(appliesTo({ ...wwcc, role: "" }, { ...shift, role: "" })).toBe(false);
  });
});

describe("matches", () => {
  it("needs the same category, and the type or name when one is set", () => {
    expect(matches(wwcc, doc({}))).toBe(true);
    expect(matches(wwcc, doc({ categoryId: "other" }))).toBe(false);
    expect(matches(wwcc, doc({ docType: "Police check", name: "Police check" }))).toBe(false);
    expect(matches(wwcc, doc({ docType: null, name: "Sarah's working with children check 2026" }))).toBe(true);
    expect(matches(firstAid, doc({ categoryId: "cat-qual", docType: null, name: "anything" }))).toBe(true);
  });
});

describe("unmetRequirements", () => {
  it("is empty when the document is held and valid", () => {
    expect(unmetRequirements([wwcc], [doc({ expiryDate: "2027-01-01" })], shift)).toEqual([]);
    expect(unmetRequirements([wwcc], [doc({})], shift)).toEqual([]);
  });
  it("reports a missing document", () => {
    const [i] = unmetRequirements([wwcc], [], shift);
    expect(i).toMatchObject({ reason: "missing", mode: "block", name: "Working with Children Check" });
  });
  it("judges expiry on the shift's day, not today", () => {
    const d = doc({ expiryDate: "2026-12-10" });
    expect(unmetRequirements([wwcc], [d], shift)).toEqual([]); // expires that day: still valid
    const [i] = unmetRequirements([wwcc], [d], { ...shift, day: "2026-12-11" });
    expect(i).toMatchObject({ reason: "expired" });
    expect(i.detail).toContain("10 Dec 2026");
  });
  it("accepts a renewed document next to an expired one", () => {
    expect(unmetRequirements([wwcc], [doc({ expiryDate: "2025-01-01" }), doc({ expiryDate: "2028-01-01" })], shift)).toEqual([]);
  });
  it("treats a rejected document as not held, but pending as held", () => {
    expect(unmetRequirements([wwcc], [doc({ verification: "rejected" })], shift)[0]).toMatchObject({ reason: "rejected" });
    expect(unmetRequirements([wwcc], [doc({ verification: "pending" })], shift)).toEqual([]);
  });
  it("only checks requirements for the shift's duty", () => {
    expect(unmetRequirements([wwcc, siteOnly], [], { siteId: "site-b", role: "Cleaner", day: "2026-12-10" })).toEqual([]);
    expect(unmetRequirements([wwcc, firstAid, siteOnly], [], shift).map((i) => i.requirementId)).toEqual(["r1", "r2", "r3"]);
  });
  it("separates blocking from warning issues", () => {
    const issues = unmetRequirements([wwcc, firstAid], [], shift);
    expect(blocking(issues).map((i) => i.requirementId)).toEqual(["r1"]);
  });
});
