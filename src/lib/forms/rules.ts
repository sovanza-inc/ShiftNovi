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

// ---- Event-triggered forms (spec §17): created when something happens on the roster instead of on a calendar ----

export type FormTrigger = "none" | "shift_start" | "shift_end" | "first_shift_at_site";
export const TRIGGERS: Record<FormTrigger, { label: string; help: string }> = {
  none: { label: "On a date", help: "Created on the start date, once or repeating." },
  shift_start: { label: "Before each shift", help: "A person gets it for each upcoming shift and should finish it before the shift starts (e.g. a vehicle inspection)." },
  shift_end: { label: "After each shift", help: "A person gets it once a shift has finished (e.g. a site checklist)." },
  first_shift_at_site: { label: "Before their first shift at a site", help: "A person gets it once, before they first work at each site (e.g. a safety induction)." },
};
export const isTrigger = (v: string): v is FormTrigger => v in TRIGGERS;

/** How far ahead of a shift a "before" form is created, and how far back a missed "after" form is still created. */
export const TRIGGER_AHEAD_DAYS = 7;
export const TRIGGER_BACK_DAYS = 30;

export type ShiftFact = { employeeId: string; siteId: string | null; startYmd: string; endYmd: string };

/**
 * The forms a trigger calls for. `shifts` are published shifts (all of a person's, so a "first shift at a site" can be
 * told from a later one). One form per person per shift day. `from`/`to` bound the assignment's own dates.
 */
export function triggered(
  trigger: Exclude<FormTrigger, "none">,
  a: { startDate: string; endDate: string | null; dueDays: number },
  shifts: ShiftFact[],
  today: string,
): { employeeId: string; occurrence: string; dueDate: string }[] {
  const back = addDays(today, -TRIGGER_BACK_DAYS);
  const ahead = addDays(today, TRIGGER_AHEAD_DAYS);
  const within = (d: string) => d >= a.startDate && (!a.endDate || d <= a.endDate);
  let picked: ShiftFact[];
  if (trigger === "first_shift_at_site") {
    const first = new Map<string, ShiftFact>();
    for (const s of [...shifts].sort((x, y) => x.startYmd.localeCompare(y.startYmd))) {
      const k = `${s.employeeId}|${s.siteId ?? ""}`;
      if (!first.has(k)) first.set(k, s);
    }
    picked = [...first.values()].filter((s) => s.startYmd >= back && s.startYmd <= ahead);
  } else if (trigger === "shift_start") {
    picked = shifts.filter((s) => s.startYmd >= today && s.startYmd <= ahead);
  } else {
    picked = shifts.filter((s) => s.endYmd <= today && s.startYmd >= back);
  }
  const seen = new Set<string>();
  const out: { employeeId: string; occurrence: string; dueDate: string }[] = [];
  for (const s of picked) {
    if (!within(s.startYmd)) continue;
    const key = `${s.employeeId}|${s.startYmd}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Before-forms are due on the shift's day; after-forms get the assignment's due days from the shift.
    out.push({ employeeId: s.employeeId, occurrence: s.startYmd, dueDate: trigger === "shift_end" ? dueFor(s.startYmd, a.dueDays) : s.startYmd });
  }
  return out;
}

// ---- Multi-step approval (spec §17: approval workflows) ----

export const MAX_APPROVAL_LEVELS = 2;
export const APPROVAL_LEVELS: Record<number, string> = { 1: "One approval (a manager or admin)", 2: "Two approvals (a manager or admin, then a different admin)" };

export type ApprovalStep = { step: number; userId: string; at: string };

/**
 * What a decision does at the current step. Approving the last step finishes the review; approving an earlier one moves
 * it to the next step. Reject and "needs changes" end or reopen it at any step. The second step needs an admin who
 * didn't give the first approval (separation of duties).
 */
export function decideReview(
  p: { levels: number; step: number; approvals: ApprovalStep[]; role: "admin" | "manager" | "employee"; userId: string },
  decision: "approved" | "rejected" | "correction_requested",
): { error: string } | { review: "approved" | "rejected" | "correction_requested" | "pending"; step: number; moved: boolean } {
  const levels = Math.min(Math.max(p.levels, 1), MAX_APPROVAL_LEVELS);
  if (p.role === "employee") return { error: "Only managers and admins can review." };
  if (p.step >= 2 && p.role !== "admin") return { error: "The second approval needs a workspace admin." };
  if (p.step >= 2 && p.approvals.some((x) => x.userId === p.userId)) return { error: "A different admin must give the second approval." };
  if (decision !== "approved") return { review: decision, step: 1, moved: false };
  if (p.step < levels) return { review: "pending", step: p.step + 1, moved: true };
  return { review: "approved", step: p.step, moved: false };
}
