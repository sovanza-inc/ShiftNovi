// Forms module rules (lead spec D7 part B, §13–17). Pure, so the builder, filling page, actions and jobs share them.
import type { FormField, FormFieldType, FormTarget } from "@/db/schema";

export type { FormField, FormFieldType, FormTarget };

export const FIELD_TYPES: Record<FormFieldType, { label: string; options?: boolean }> = {
  short_text: { label: "Short text" },
  long_text: { label: "Long text" },
  number: { label: "Number" },
  date: { label: "Date" },
  time: { label: "Time" },
  dropdown: { label: "Dropdown", options: true },
  multiple_choice: { label: "Multiple choice", options: true },
  checkboxes: { label: "Checkboxes", options: true },
  yes_no: { label: "Yes / No" },
  pass_fail: { label: "Pass / Fail" },
  rating: { label: "Rating (1–5)" },
  signature: { label: "Signature" },
  photo: { label: "Photo capture" },
  file: { label: "File upload" },
  location: { label: "Location capture" },
};

/** Types whose answer is a stored file (signature image, photo, document). */
export const FILE_TYPES: FormFieldType[] = ["signature", "photo", "file"];

export const FORM_CATEGORIES = ["Safety", "Inspection", "Onboarding", "Compliance", "Incident & hazard", "Daily report", "Training", "Other"];

export const FIXED_CHOICES: Partial<Record<FormFieldType, string[]>> = { yes_no: ["Yes", "No"], pass_fail: ["Pass", "Fail"], rating: ["1", "2", "3", "4", "5"] };
export const choicesOf = (f: FormField) => FIXED_CHOICES[f.type] ?? f.options ?? [];

export type Answers = Record<string, unknown>;

const isEmpty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

/** Conditional questions: a field with showIf only appears when the other field has that answer (or includes it, for checkboxes). */
export function isVisible(field: FormField, answers: Answers, fields: FormField[]): boolean {
  if (!field.showIf) return true;
  const parent = fields.find((f) => f.id === field.showIf!.fieldId);
  if (!parent || !isVisible(parent, answers, fields)) return false;
  const v = answers[parent.id];
  return Array.isArray(v) ? v.includes(field.showIf.equals) : v === field.showIf.equals;
}

/** Check a submission. Hidden fields are never required. Returns messages by field id (empty when valid). */
export function validateAnswers(fields: FormField[], answers: Answers): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of fields) {
    if (!isVisible(f, answers, fields)) continue;
    const v = answers[f.id];
    if (isEmpty(v)) {
      if (f.required) errors[f.id] = "This question is required.";
      continue;
    }
    const choices = choicesOf(f);
    if (f.type === "number" && !Number.isFinite(Number(v))) errors[f.id] = "Enter a number.";
    else if (f.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) errors[f.id] = "Choose a date.";
    else if (f.type === "time" && !/^\d{2}:\d{2}$/.test(String(v))) errors[f.id] = "Choose a time.";
    else if (f.type === "checkboxes" && (!Array.isArray(v) || v.some((x) => !choices.includes(String(x))))) errors[f.id] = "Choose from the options.";
    else if (choices.length && f.type !== "checkboxes" && !choices.includes(String(v))) errors[f.id] = "Choose one of the options.";
    else if (f.type === "location" && !/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(String(v))) errors[f.id] = "Capture your location.";
    else if ((f.type === "short_text" && String(v).length > 300) || String(v).length > 5000) errors[f.id] = "That answer is too long.";
  }
  return errors;
}

/** Check a template before it's saved. */
export function validateTemplate(fields: FormField[]): string | null {
  if (!fields.length) return "Add at least one question.";
  const ids = new Set<string>();
  for (const [i, f] of fields.entries()) {
    if (!f.label.trim()) return `Question ${i + 1} needs a label.`;
    if (!(f.type in FIELD_TYPES)) return `Question ${i + 1} has an unknown type.`;
    if (FIELD_TYPES[f.type].options && (f.options ?? []).filter((o) => o.trim()).length < 2) return `“${f.label}” needs at least two options.`;
    if (f.showIf) {
      const parent = fields.findIndex((p) => p.id === f.showIf!.fieldId);
      if (parent < 0 || parent >= i) return `“${f.label}” can only depend on a question above it.`;
    }
    if (ids.has(f.id)) return "Two questions share an id.";
    ids.add(f.id);
  }
  return null;
}

export type FormStatus = "not_started" | "in_progress" | "overdue" | "under_review" | "completed" | "approved" | "rejected" | "correction_requested" | "cancelled";
export const STATUS_LABEL: Record<FormStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  overdue: "Overdue",
  under_review: "Under review",
  completed: "Completed",
  approved: "Approved",
  rejected: "Rejected",
  correction_requested: "Correction requested",
  cancelled: "Cancelled",
};

type RequestState = {
  status: "not_started" | "in_progress" | "submitted" | "cancelled";
  review: "not_required" | "pending" | "approved" | "rejected" | "correction_requested";
  dueDate: string | null;
};

/** One status to show, combining submission and review (tracked separately in the data). */
export function formStatus(r: RequestState, today: string): FormStatus {
  if (r.status === "cancelled") return "cancelled";
  if (r.status === "submitted") {
    if (r.review === "pending") return "under_review";
    if (r.review === "approved") return "approved";
    if (r.review === "rejected") return "rejected";
    if (r.review === "correction_requested") return "correction_requested";
    return "completed";
  }
  if (r.review === "correction_requested") return "correction_requested";
  if (r.dueDate && r.dueDate < today) return "overdue";
  return r.status === "in_progress" ? "in_progress" : "not_started";
}

/** Summary-card bucket (§13): completed, pending (includes overdue and corrections), or neither. */
export function bucketOf(s: FormStatus): "completed" | "pending" | null {
  if (s === "completed" || s === "approved") return "completed";
  if (s === "cancelled" || s === "rejected") return null;
  return "pending";
}

/** Whether the person can still fill in or edit their answers. */
export const canFill = (s: FormStatus) => ["not_started", "in_progress", "overdue", "correction_requested"].includes(s);

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
function addMonths(ymd: string, n: number) {
  const [y, m, d] = ymd.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Occurrence start dates of an assignment up to `until` (inclusive). A one-time form has just its start date. */
export function occurrences(a: { recurrence: "once" | "daily" | "weekly" | "monthly"; startDate: string; endDate: string | null }, until: string): string[] {
  const out: string[] = [];
  const end = a.endDate && a.endDate < until ? a.endDate : until;
  for (let i = 0, d = a.startDate; d <= end && i < 400; i++) {
    out.push(d);
    if (a.recurrence === "once") break;
    d = a.recurrence === "daily" ? addDays(a.startDate, i + 1) : a.recurrence === "weekly" ? addDays(a.startDate, 7 * (i + 1)) : addMonths(a.startDate, i + 1);
  }
  return out;
}
export const dueFor = (occurrence: string, dueDays: number) => addDays(occurrence, dueDays);

export type TargetPerson = {
  id: string;
  jobTitle: string | null;
  siteId: string | null;
  additionalSiteIds: string[];
  teamId: string | null;
  additionalTeamIds: string[];
  employmentType: string | null;
};

/** Assignment by individual, role (job title), site, team or employment type (§17). */
export function matchesTarget(p: TargetPerson, t: FormTarget): boolean {
  switch (t.kind) {
    case "everyone":
      return true;
    case "people":
      return t.values.includes(p.id);
    case "role":
      return !!p.jobTitle && t.values.some((v) => v.toLowerCase() === p.jobTitle!.toLowerCase());
    case "site":
      return [p.siteId, ...p.additionalSiteIds].some((s) => s && t.values.includes(s));
    case "team":
      return [p.teamId, ...p.additionalTeamIds].some((s) => s && t.values.includes(s));
    case "employment_type":
      return !!p.employmentType && t.values.includes(p.employmentType);
  }
}

export const newFieldId = () => `f${Math.random().toString(36).slice(2, 9)}`;
