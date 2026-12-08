import { describe, expect, it } from "vitest";
import { answerText, submissionsTable, type ExportRequest } from "./export";
import type { FormField } from "./rules";

const f = (id: string, label: string, type: FormField["type"] = "short_text") => ({ id, label, type }) as FormField;
const req = (over: Partial<ExportRequest>): ExportRequest => ({
  person: "A B",
  assigned: "1 Dec",
  due: "—",
  status: "Completed",
  submitted: "1 Dec",
  reviewNote: null,
  answers: {},
  fieldsSnapshot: null,
  ...over,
});

describe("answerText", () => {
  it("formats each kind of answer", () => {
    expect(answerText({ type: "checkboxes" }, ["a", "b"])).toBe("a, b");
    expect(answerText({ type: "photo" }, { fileId: "x", name: "p.jpg", mime: "image/jpeg" })).toBe("p.jpg");
    expect(answerText({ type: "signature" }, { fileId: "x", name: "signature.png", mime: "image/png" })).toBe("Signed");
    expect(answerText({ type: "number" }, 5)).toBe("5");
    expect(answerText({ type: "short_text" }, undefined)).toBe("");
  });
});

describe("submissionsTable", () => {
  it("has a column per question and a row per submission", () => {
    const t = submissionsTable([f("q1", "Vehicle"), f("q2", "Odometer", "number")], [req({ answers: { q1: "Hilux", q2: 120 } }), req({ person: "C D", answers: { q1: "Corolla" } })]);
    expect(t.columns.map((c) => c.label)).toEqual(["Employee", "Date", "Due", "Status", "Submitted", "Vehicle", "Odometer", "Review note"]);
    expect(t.rows[0]).toMatchObject({ f_q1: "Hilux", f_q2: "120" });
    expect(t.rows[1]).toMatchObject({ person: "C D", f_q1: "Corolla", f_q2: "" });
  });
  it("keeps questions that only exist in an older version", () => {
    const t = submissionsTable([f("q1", "Vehicle")], [req({ answers: { old: "x" }, fieldsSnapshot: [f("q1", "Vehicle"), f("old", "Old question")] })]);
    expect(t.columns.map((c) => c.label)).toContain("Old question");
    expect(t.rows[0].f_old).toBe("x");
  });
});
