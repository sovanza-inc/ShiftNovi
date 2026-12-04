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
