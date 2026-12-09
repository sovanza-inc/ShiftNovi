import { describe, expect, it } from "vitest";
import { applyTicks, checklistProgress, dueState, isClosed, isOpenForWork, parseChecklist, parseTask, returnError, submitError, taskTotals } from "./rules";

const ok = { title: "  Restock  supplies ", instructions: "Use the blue trolley.", dueDate: "2026-12-12", checklist: "- Mop floors\n2) Empty bins\n\nmop floors\n" };

describe("parseChecklist", () => {
  it("splits lines, strips bullets, drops blanks and duplicates", () => {
    const r = parseChecklist("- Mop floors\n2) Empty bins\n\nmop floors\n• Wipe desks");
    expect(r).toEqual({
      items: [
        { id: "1", text: "Mop floors", done: false },
        { id: "2", text: "Empty bins", done: false },
        { id: "3", text: "Wipe desks", done: false },
      ],
    });
  });
  it("limits size", () => {
    expect(parseChecklist(Array.from({ length: 21 }, (_, i) => `item ${i}`).join("\n"))).toHaveProperty("error");
    expect(parseChecklist("x".repeat(121))).toHaveProperty("error");
    expect(parseChecklist("")).toEqual({ items: [] });
  });
});

describe("parseTask", () => {
  it("accepts a task and cleans the text", () => {
    expect(parseTask(ok, "2026-12-10")).toEqual({
      value: {
        title: "Restock supplies",
        instructions: "Use the blue trolley.",
        dueDate: "2026-12-12",
        checklist: [
          { id: "1", text: "Mop floors", done: false },
          { id: "2", text: "Empty bins", done: false },
        ],
      },
    });
  });
  it("allows no due date and no checklist", () => {
    expect(parseTask({ ...ok, dueDate: "", checklist: "" }, "2026-12-10")).toMatchObject({ value: { dueDate: null, checklist: [] } });
  });
  it("accepts today but not the past", () => {
    expect(parseTask({ ...ok, dueDate: "2026-12-10" }, "2026-12-10")).toHaveProperty("value");
    expect(parseTask({ ...ok, dueDate: "2026-12-09" }, "2026-12-10")).toHaveProperty("errors.dueDate");
    expect(parseTask({ ...ok, dueDate: "2026-02-30" }, "2026-12-10")).toHaveProperty("errors.dueDate");
  });
  it("needs a title and limits the instructions", () => {
    expect(parseTask({ ...ok, title: "ab" }, "2026-12-10")).toHaveProperty("errors.title");
    expect(parseTask({ ...ok, instructions: "x".repeat(2001) }, "2026-12-10")).toHaveProperty("errors.instructions");
  });
});

describe("checklist progress", () => {
  const items = [
    { id: "1", text: "a", done: false },
    { id: "2", text: "b", done: false },
  ];
  it("ticks by id and ignores unknown ids", () => {
    const t = applyTicks(items, ["2", "99"]);
    expect(t.map((x) => x.done)).toEqual([false, true]);
    expect(t.map((x) => x.text)).toEqual(["a", "b"]);
    expect(checklistProgress(t)).toEqual({ done: 1, total: 2 });
  });
  it("needs every item ticked to submit", () => {
    expect(submitError(items)).toContain("0 of 2");
    expect(submitError(applyTicks(items, ["1", "2"]))).toBeNull();
    expect(submitError([])).toBeNull();
  });
});

describe("due state and totals", () => {
  it("grades urgency only for work still open", () => {
    expect(dueState("2026-12-09", "assigned", "2026-12-10")).toBe("overdue");
    expect(dueState("2026-12-10", "in_progress", "2026-12-10")).toBe("today");
    expect(dueState("2026-12-12", "returned", "2026-12-10")).toBe("soon");
    expect(dueState("2026-12-20", "assigned", "2026-12-10")).toBe("later");
    expect(dueState("2026-12-09", "submitted", "2026-12-10")).toBe("none");
    expect(dueState("2026-12-09", "approved", "2026-12-10")).toBe("none");
    expect(dueState(null, "assigned", "2026-12-10")).toBe("none");
  });
  it("counts open, overdue, review and done", () => {
    const t = taskTotals(
      [
        { status: "assigned", dueDate: "2026-12-01" },
        { status: "in_progress", dueDate: null },
        { status: "submitted", dueDate: "2026-12-01" },
        { status: "approved", dueDate: null },
        { status: "cancelled", dueDate: null },
      ],
      "2026-12-10",
    );
    expect(t).toEqual({ open: 2, overdue: 1, review: 1, done: 1 });
  });
  it("knows which statuses are workable or closed", () => {
    expect(["assigned", "in_progress", "returned"].every((s) => isOpenForWork(s as never))).toBe(true);
    expect(isOpenForWork("submitted")).toBe(false);
    expect(isClosed("approved") && isClosed("cancelled") && !isClosed("returned")).toBe(true);
    expect(returnError("")).not.toBeNull();
    expect(returnError("Redo the stairs")).toBeNull();
  });
});
