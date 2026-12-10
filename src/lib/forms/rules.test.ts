import { describe, expect, it } from "vitest";
import { type FormField, formStatus, isVisible, matchesTarget, occurrences, validateAnswers, validateTemplate } from "./rules";

const fields: FormField[] = [
  { id: "damage", type: "yes_no", label: "Any damage?", required: true },
  { id: "what", type: "long_text", label: "Describe the damage", required: true, showIf: { fieldId: "damage", equals: "Yes" } },
  { id: "tyres", type: "pass_fail", label: "Tyres", required: false },
  { id: "items", type: "checkboxes", label: "Kit", required: false, options: ["Gloves", "Mask"] },
];

describe("conditional questions", () => {
  it("shows a follow-up only for the matching answer and doesn't require it otherwise", () => {
    expect(isVisible(fields[1], { damage: "No" }, fields)).toBe(false);
    expect(validateAnswers(fields, { damage: "No" })).toEqual({});
    expect(validateAnswers(fields, { damage: "Yes" })).toEqual({ what: "This question is required." });
  });
  it("checks choices", () => {
    expect(validateAnswers(fields, { damage: "Maybe" }).damage).toBe("Choose one of the options.");
    expect(validateAnswers(fields, { damage: "No", items: ["Gloves", "Hat"] }).items).toBe("Choose from the options.");
  });
});

describe("validateTemplate", () => {
  it("needs labels, options and a parent above", () => {
    expect(validateTemplate([])).toBe("Add at least one question.");
    expect(validateTemplate([{ id: "a", type: "dropdown", label: "Pick", required: true, options: ["One"] }])).toContain("two options");
    expect(validateTemplate([fields[1], fields[0]])).toContain("question above");
    expect(validateTemplate(fields)).toBeNull();
  });
});

describe("formStatus", () => {
  const today = "2026-12-03";
  it("tracks submission and review separately", () => {
    expect(formStatus({ status: "not_started", review: "not_required", dueDate: "2026-12-01" }, today)).toBe("overdue");
    expect(formStatus({ status: "submitted", review: "pending", dueDate: "2026-12-01" }, today)).toBe("under_review");
    expect(formStatus({ status: "submitted", review: "not_required", dueDate: null }, today)).toBe("completed");
    expect(formStatus({ status: "in_progress", review: "correction_requested", dueDate: null }, today)).toBe("correction_requested");
  });
});

describe("occurrences", () => {
  it("repeats weekly and monthly (clamped to month end)", () => {
    expect(occurrences({ recurrence: "weekly", startDate: "2026-12-01", endDate: null }, "2026-12-20")).toEqual(["2026-12-01", "2026-12-08", "2026-12-15"]);
    expect(occurrences({ recurrence: "monthly", startDate: "2027-01-31", endDate: null }, "2027-03-31")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(occurrences({ recurrence: "once", startDate: "2026-12-05", endDate: null }, "2026-12-03")).toEqual([]);
  });
});

describe("matchesTarget", () => {
  const p = { id: "p1", jobTitle: "Cleaner", siteId: "s1", additionalSiteIds: ["s2"], teamId: null, additionalTeamIds: [], employmentType: "casual" };
  it("matches by role, additional site and employment type", () => {
    expect(matchesTarget(p, { kind: "role", values: ["cleaner"] })).toBe(true);
    expect(matchesTarget(p, { kind: "site", values: ["s2"] })).toBe(true);
    expect(matchesTarget(p, { kind: "employment_type", values: ["full_time"] })).toBe(false);
  });
});

import { decideReview, triggered } from "./rules";

const sh = (employeeId: string, siteId: string | null, startYmd: string, endYmd = startYmd) => ({ employeeId, siteId, startYmd, endYmd });
const asg = { startDate: "2026-01-01", endDate: null, dueDays: 3 };

describe("triggered forms", () => {
  it("before a shift: upcoming shifts only, due on the shift day", () => {
    const r = triggered("shift_start", asg, [sh("a", "s1", "2026-12-10"), sh("a", "s1", "2026-12-12"), sh("a", "s1", "2026-12-25")], "2026-12-11");
    expect(r).toEqual([{ employeeId: "a", occurrence: "2026-12-12", dueDate: "2026-12-12" }]);
  });
  it("after a shift: finished shifts in the last 30 days, due days after the shift", () => {
    const r = triggered("shift_end", asg, [sh("a", "s1", "2026-12-10"), sh("a", "s1", "2026-12-12"), sh("a", "s1", "2026-10-01")], "2026-12-11");
    expect(r).toEqual([{ employeeId: "a", occurrence: "2026-12-10", dueDate: "2026-12-13" }]);
  });
  it("first shift at a site: once per person and site, not for later shifts", () => {
    const r = triggered("first_shift_at_site", asg, [sh("a", "s1", "2026-12-12"), sh("a", "s1", "2026-12-14"), sh("a", "s2", "2026-12-15")], "2026-12-11");
    expect(r.map((x) => x.occurrence)).toEqual(["2026-12-12", "2026-12-15"]);
  });
  it("doesn't treat a long-ago first shift as new", () => {
    expect(triggered("first_shift_at_site", asg, [sh("a", "s1", "2026-01-05"), sh("a", "s1", "2026-12-12")], "2026-12-11")).toEqual([]);
  });
  it("one form per person per day and respects the assignment's dates", () => {
    expect(triggered("shift_start", asg, [sh("a", "s1", "2026-12-12"), sh("a", "s2", "2026-12-12")], "2026-12-11")).toHaveLength(1);
    expect(triggered("shift_start", { ...asg, endDate: "2026-12-11" }, [sh("a", "s1", "2026-12-12")], "2026-12-11")).toEqual([]);
  });
});

describe("decideReview", () => {
  const base = { levels: 2, step: 1, approvals: [], role: "manager" as const, userId: "u1" };
  it("one level: approving finishes", () => {
    expect(decideReview({ ...base, levels: 1 }, "approved")).toEqual({ review: "approved", step: 1, moved: false });
  });
  it("two levels: the first approval moves to step 2 and stays pending", () => {
    expect(decideReview(base, "approved")).toEqual({ review: "pending", step: 2, moved: true });
  });
  it("the second step needs an admin who didn't give the first approval", () => {
    const at = { step: 2, approvals: [{ step: 1, userId: "u1", at: "x" }] };
    expect(decideReview({ ...base, ...at }, "approved")).toHaveProperty("error");
    expect(decideReview({ ...base, ...at, role: "admin", userId: "u1" }, "approved")).toHaveProperty("error");
    expect(decideReview({ ...base, ...at, role: "admin", userId: "u2" }, "approved")).toEqual({ review: "approved", step: 2, moved: false });
  });
  it("reject and needs-changes work at any step and restart the steps", () => {
    expect(decideReview({ ...base, step: 2, role: "admin", userId: "u2" }, "correction_requested")).toEqual({ review: "correction_requested", step: 1, moved: false });
    expect(decideReview(base, "rejected")).toEqual({ review: "rejected", step: 1, moved: false });
  });
  it("employees can't review", () => {
    expect(decideReview({ ...base, role: "employee" }, "approved")).toHaveProperty("error");
  });
});
