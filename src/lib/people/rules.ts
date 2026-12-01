// People module rules from the lead's spec (Dec 2026). Pure, so forms, server actions and tests share them.
import { addDays } from "@/lib/dates";

export const PERSON_TYPES = {
  employee: { label: "Employee", hint: "Staff on your payroll (including apprentice / trainee)" },
  contractor: { label: "Contractor / Subcontractor", hint: "Independent contractor (with ABN)" },
  labour_hire: { label: "Labour Hire", hint: "Agency worker (from a labour hire provider)" },
  intern: { label: "Intern / Work Placement", hint: "Short-term placement or internship" },
  student: { label: "Student", hint: "School or tertiary student" },
  volunteer: { label: "Volunteer", hint: "Unpaid role (where applicable)" },
  visitor: { label: "Visitor / Day Pass", hint: "Temporary access (site or facility)" },
} as const;
export type PersonType = keyof typeof PERSON_TYPES;
export const isPersonType = (t: string): t is PersonType => t in PERSON_TYPES;

export const PROFILE_TABS = [
  { key: "personal", label: "Personal" },
  { key: "employment", label: "Employment" },
  { key: "pay", label: "Pay Conditions" },
  { key: "availability", label: "Availability" },
  { key: "access", label: "Clock-In & Access" },
  { key: "payroll", label: "Payroll" },
  { key: "documents", label: "Documents & Forms" },
] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number]["key"];

/** Tabs that apply to a person type. Students, volunteers and visitors have no pay or payroll; visitors no employment. */
export function tabsFor(type: PersonType, opts: { payroll: boolean; forms: boolean }) {
  const noPay = type === "student" || type === "volunteer" || type === "visitor";
  return PROFILE_TABS.filter((t) => {
    if (t.key === "employment") return type !== "visitor";
    if (t.key === "pay") return !noPay;
    if (t.key === "payroll") return !noPay && opts.payroll;
    if (t.key === "availability") return type !== "visitor";
    return true;
  }).map((t) => (t.key === "documents" && !opts.forms ? { ...t, label: "Documents" } : t));
}

/** Person ID: 1–9 letters or digits, entered by an admin. Leading zeros are kept (it's text). */
export const PERSON_ID_RE = /^[A-Za-z0-9]{1,9}$/;
export const PERSON_ID_HELP = "Enter 1–9 letters or numbers. Must be unique.";
export function personIdError(id: string) {
  if (!id) return "Enter a Person ID.";
  if (!PERSON_ID_RE.test(id)) return id.length > 9 ? "Use 9 characters or fewer." : "Use letters and numbers only (no spaces, dashes or symbols).";
  return null;
}

export const GENDERS = ["Male", "Female", "Non-binary", "Other", "Prefer not to say"] as const;
export const RELATIONSHIPS = ["Spouse / Partner", "Parent", "Child", "Sibling", "Relative", "Friend", "Guardian", "Other"] as const;

export const EMPLOYMENT_TYPES = { full_time: "Full-time", part_time: "Part-time", casual: "Casual" } as const;
export const EMPLOYMENT_STATUSES = {
  active: "Active",
  pending_start: "Pending Start",
  on_leave: "On Leave",
  suspended: "Suspended",
  terminated: "Terminated",
  inactive: "Inactive",
} as const;
export const PROBATION_MONTHS = [1, 2, 3, 6, 12] as const;

/** Countries offered in phone pickers; Australia first (the default). */
export const DIAL_CODES = [
  { iso: "AU", flag: "🇦🇺", code: "61", name: "Australia" },
  { iso: "NZ", flag: "🇳🇿", code: "64", name: "New Zealand" },
  { iso: "GB", flag: "🇬🇧", code: "44", name: "United Kingdom" },
  { iso: "US", flag: "🇺🇸", code: "1", name: "United States" },
  { iso: "IN", flag: "🇮🇳", code: "91", name: "India" },
  { iso: "PK", flag: "🇵🇰", code: "92", name: "Pakistan" },
  { iso: "PH", flag: "🇵🇭", code: "63", name: "Philippines" },
  { iso: "CN", flag: "🇨🇳", code: "86", name: "China" },
  { iso: "VN", flag: "🇻🇳", code: "84", name: "Vietnam" },
  { iso: "NP", flag: "🇳🇵", code: "977", name: "Nepal" },
] as const;

/**
 * Normalise a phone number to E.164 ("+61412345678"). Accepts local formats ("0412 345 678") with a country code.
 * Australian numbers must be 9 digits after the trunk 0; others 6–14 digits.
 */
export function toE164(countryCode: string, raw: string): { ok: true; value: string } | { ok: false; error: string } {
  let digits = raw.replace(/[\s()-]/g, "");
  if (digits.startsWith("+")) {
    digits = digits.slice(1);
    if (!/^\d{7,15}$/.test(digits)) return { ok: false, error: "Enter a valid phone number." };
    return { ok: true, value: `+${digits}` };
  }
  if (!/^\d+$/.test(digits)) return { ok: false, error: "Use digits only." };
  digits = digits.replace(/^0/, "");
  if (countryCode === "61" && !/^[2-478]\d{8}$/.test(digits)) return { ok: false, error: "Enter a 10-digit Australian number, e.g. 0412 345 678." };
  if (digits.length < 6 || digits.length > 14) return { ok: false, error: "Enter a valid phone number." };
  return { ok: true, value: `+${countryCode}${digits}` };
}

/** Split a stored E.164 number back into the picker's country code and local number. */
export function fromE164(value: string | null | undefined) {
  if (!value?.startsWith("+")) return { code: "61", local: value ?? "" };
  const match = [...DIAL_CODES].sort((a, b) => b.code.length - a.code.length).find((c) => value.startsWith(`+${c.code}`));
  if (!match) return { code: "61", local: value };
  const local = value.slice(match.code.length + 1);
  return { code: match.code, local: match.code === "61" ? `0${local}` : local };
}

/** Probation end: start date plus whole months, the day before the same date (e.g. 9 Dec + 3 months → 8 Mar). */
export function probationEnd(start: string, months: number) {
  const d = new Date(`${start}T12:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months, 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return addDays(d.toISOString().slice(0, 10), -1);
}

/** Reporting lines can't point at the person or loop back to them. `managerOf` maps person → manager. */
export function managerError(personId: string | null, managerId: string | null, secondaryId: string | null, managerOf: Map<string, string | null>) {
  if (managerId && managerId === personId) return "A person can't report to themselves.";
  if (secondaryId && secondaryId === personId) return "A person can't be their own secondary manager.";
  if (managerId && secondaryId && managerId === secondaryId) return "Choose different primary and secondary managers.";
  if (personId && managerId) {
    const seen = new Set<string>();
    for (let m: string | null | undefined = managerId; m; m = managerOf.get(m)) {
      if (m === personId) return "That would create a circular reporting line.";
      if (seen.has(m)) break;
      seen.add(m);
    }
  }
  return null;
}
