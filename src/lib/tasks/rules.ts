// Tasks (lead spec: Tasks module, My Tasks §7.10). Managers allocate a task to a person or team with instructions, a due
// date and a checklist; the person ticks items, adds photos and a note, and submits; a manager completes it or sends it back.
// Pure, so the forms, actions and pages share it.

export type TaskStatus = "assigned" | "in_progress" | "submitted" | "approved" | "returned" | "cancelled";
export const TASK_STATUS: Record<TaskStatus, { label: string; tone: "info" | "success" | "danger" | "warning" | "neutral" }> = {
  assigned: { label: "To do", tone: "neutral" },
  in_progress: { label: "In progress", tone: "info" },
  submitted: { label: "Awaiting review", tone: "warning" },
  approved: { label: "Completed", tone: "success" },
  returned: { label: "Sent back", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
export const isTaskStatus = (v: string): v is TaskStatus => v in TASK_STATUS;

/** The person can still work on the task. */
export const isOpenForWork = (s: TaskStatus) => s === "assigned" || s === "in_progress" || s === "returned";
/** Finished: no further changes by anyone. */
export const isClosed = (s: TaskStatus) => s === "approved" || s === "cancelled";

export type ChecklistItem = { id: string; text: string; done: boolean };
export const MAX_CHECKLIST = 20;
export const MAX_PHOTOS = 8;

const isYmd = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const clean = (v: string) => v.trim().replace(/\s+/g, " ");

/** One checklist item per line; blank lines and duplicates are dropped. */
export function parseChecklist(text: string): { items: ChecklistItem[] } | { error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => clean(l.replace(/^[-*•\d.)\s]+(?=\S)/, "")))
    .filter(Boolean);
  const unique = lines.filter((l, i) => lines.findIndex((x) => x.toLowerCase() === l.toLowerCase()) === i);
  if (unique.length > MAX_CHECKLIST) return { error: `A checklist can have up to ${MAX_CHECKLIST} items.` };
  if (unique.some((l) => l.length > 120)) return { error: "Keep each checklist item to 120 characters." };
  return { items: unique.map((t, i) => ({ id: String(i + 1), text: t, done: false })) };
}

export type TaskInput = { title: string; instructions: string; dueDate: string; checklist: string };
export type TaskValue = { title: string; instructions: string; dueDate: string | null; checklist: ChecklistItem[] };

export function parseTask(i: TaskInput, today: string): { value: TaskValue } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const title = clean(i.title);
  if (title.length < 3) errors.title = "Give the task a short title.";
  else if (title.length > 120) errors.title = "Keep the title to 120 characters.";
  const instructions = i.instructions.trim();
  if (instructions.length > 2000) errors.instructions = "Keep the instructions to 2,000 characters.";
  let dueDate: string | null = null;
  if (i.dueDate.trim() !== "") {
    if (!isYmd(i.dueDate)) errors.dueDate = "Enter a valid due date.";
    else if (i.dueDate < today) errors.dueDate = "The due date can't be in the past.";
    else dueDate = i.dueDate;
  }
  const list = parseChecklist(i.checklist);
  if ("error" in list) errors.checklist = list.error;
  if (Object.keys(errors).length) return { errors };
  return { value: { title, instructions, dueDate, checklist: "items" in list ? list.items : [] } };
}

/** Tick or untick items by id. Unknown ids are ignored, and item text can't change. */
export const applyTicks = (items: ChecklistItem[], doneIds: string[]): ChecklistItem[] => items.map((x) => ({ ...x, done: doneIds.includes(x.id) }));

export const checklistProgress = (items: ChecklistItem[]) => ({ done: items.filter((x) => x.done).length, total: items.length });

/** Why a task can't be submitted yet, or null. Every checklist item must be ticked. */
export function submitError(items: ChecklistItem[]): string | null {
  const p = checklistProgress(items);
  return p.done < p.total ? `Tick every checklist item first (${p.done} of ${p.total} done).` : null;
}

export type Due = "overdue" | "today" | "soon" | "later" | "none";
/** How urgent a task is. Closed or submitted tasks aren't urgent any more. */
export function dueState(dueDate: string | null, status: TaskStatus, today: string): Due {
  if (!dueDate || !isOpenForWork(status)) return "none";
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  const days = Math.round((Date.parse(`${dueDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return days <= 2 ? "soon" : "later";
}
export const DUE_LABEL: Record<Due, string> = { overdue: "Overdue", today: "Due today", soon: "Due soon", later: "", none: "" };

export function taskTotals(tasks: { status: TaskStatus; dueDate: string | null }[], today: string) {
  const open = tasks.filter((t) => isOpenForWork(t.status));
  return {
    open: open.length,
    overdue: open.filter((t) => dueState(t.dueDate, t.status, today) === "overdue").length,
    review: tasks.filter((t) => t.status === "submitted").length,
    done: tasks.filter((t) => t.status === "approved").length,
  };
}

/** Sending a task back needs a reason, so the person knows what to fix. */
export const returnError = (note: string) => (note.trim().length < 3 ? "Add a short reason so the person knows what to fix." : null);
