// Pay Conditions (lead spec D3), admin-entered groundwork: award and classification, rate type, ordinary hours,
// allowances and pay details, plus a compliance summary. No award library is connected yet, so nothing here is
// checked against an award and the summary says so. Pure, so the form, action and checks share it.

export const INSTRUMENTS = { award: "Modern Award", enterprise_agreement: "Enterprise Agreement", award_free: "Award-free", other: "Other" } as const;
export const RATE_TYPES = { hourly: "Hourly", salary: "Salary", piecework: "Piecework" } as const;
export const HOURS_PATTERNS = { fixed: "Fixed", flexible: "Flexible", rotating: "Rotating roster", variable: "Variable as rostered" } as const;
export const PAY_SCHEDULES = { weekly: "Weekly", fortnightly: "Fortnightly", monthly: "Monthly" } as const;
export const ALLOWANCE_FREQUENCIES = {
  hour: "Per hour",
  shift: "Per shift",
  day: "Per day",
  week: "Per week",
  fortnight: "Per fortnight",
  period: "Per pay period",
  km: "Per km",
  occurrence: "Per occurrence",
} as const;

type Key<T> = keyof T & string;
export type Allowance = { name: string; amount: number; frequency: Key<typeof ALLOWANCE_FREQUENCIES>; taxable: boolean; from: string; until: string };

export type PayConditions = {
  instrument: Key<typeof INSTRUMENTS>;
  awardName: string;
  classification: string;
  awardEffective: string;
  rateType: Key<typeof RATE_TYPES>;
  /** Annual salary in AUD when the rate type is salary. */
  salary: number | null;
  /** Casual loading, percent. */
  casualLoading: number | null;
  hoursPattern: Key<typeof HOURS_PATTERNS>;
  weeklyHours: number | null;
  daysPerWeek: number | null;
  minEngagementHours: number | null;
  paySchedule: Key<typeof PAY_SCHEDULES>;
  payGroup: string;
  costCentre: string;
  allowances: Allowance[];
};

export const EMPTY_CONDITIONS: PayConditions = {
  instrument: "award_free",
  awardName: "",
  classification: "",
  awardEffective: "",
  rateType: "hourly",
  salary: null,
  casualLoading: null,
  hoursPattern: "variable",
  weeklyHours: null,
  daysPerWeek: null,
  minEngagementHours: null,
  paySchedule: "fortnightly",
  payGroup: "",
  costCentre: "",
  allowances: [],
};

/** Stored conditions with defaults filled in, so older or partial records never break the form. */
export const withDefaults = (c: Partial<PayConditions> | null | undefined): PayConditions => ({ ...EMPTY_CONDITIONS, ...(c ?? {}), allowances: c?.allowances ?? [] });

const oneOf = <T extends Record<string, string>>(map: T, v: string, fallback: Key<T>): Key<T> => (v in map ? (v as Key<T>) : fallback);
const num = (v: string): number | null | "bad" => {
  if (v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : "bad";
};
const isYmd = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const MAX_ALLOWANCES = 10;

/** Read the submitted form (`get(name)`; allowance rows are `al.<n>.<field>`) into conditions, or a message per field. */
export function parseConditions(get: (k: string) => string, rowCount: number): { value: PayConditions; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const n = (k: string, max: number, msg: string) => {
    const v = num(get(k));
    if (v === "bad" || (v !== null && v > max)) {
      errors[k] = msg;
      return null;
    }
    return v;
  };
  const awardEffective = get("awardEffective");
  if (awardEffective && !isYmd(awardEffective)) errors.awardEffective = "Enter a valid date.";
  const allowances: Allowance[] = [];
  for (let i = 0; i < Math.min(rowCount, MAX_ALLOWANCES); i++) {
    const name = get(`al.${i}.name`).slice(0, 80);
    const amountRaw = get(`al.${i}.amount`);
    if (!name && !amountRaw) continue; // an empty row is simply dropped
    const amount = num(amountRaw);
    if (!name) errors[`al.${i}.name`] = "Name the allowance.";
    if (amount === null || amount === "bad" || amount > 10_000) errors[`al.${i}.amount`] = "Enter an amount in AUD.";
    const from = get(`al.${i}.from`);
    const until = get(`al.${i}.until`);
    if (from && !isYmd(from)) errors[`al.${i}.from`] = "Enter a valid date.";
    if (until && !isYmd(until)) errors[`al.${i}.until`] = "Enter a valid date.";
    else if (from && until && until < from) errors[`al.${i}.until`] = "Must be on or after the start.";
    allowances.push({
      name,
      amount: typeof amount === "number" ? amount : 0,
      frequency: oneOf(ALLOWANCE_FREQUENCIES, get(`al.${i}.frequency`), "shift"),
      taxable: get(`al.${i}.taxable`) === "on",
      from,
      until,
    });
  }
  const value: PayConditions = {
    instrument: oneOf(INSTRUMENTS, get("instrument"), "award_free"),
    awardName: get("awardName").slice(0, 120),
    classification: get("classification").slice(0, 120),
    awardEffective,
    rateType: oneOf(RATE_TYPES, get("rateType"), "hourly"),
    salary: n("salary", 10_000_000, "Enter an annual salary in AUD."),
    casualLoading: n("casualLoading", 100, "Enter a percentage from 0 to 100."),
    hoursPattern: oneOf(HOURS_PATTERNS, get("hoursPattern"), "variable"),
    weeklyHours: n("weeklyHours", 168, "Enter hours from 0 to 168."),
    daysPerWeek: n("daysPerWeek", 7, "Enter days from 0 to 7."),
    minEngagementHours: n("minEngagementHours", 24, "Enter hours from 0 to 24."),
    paySchedule: oneOf(PAY_SCHEDULES, get("paySchedule"), "fortnightly"),
    payGroup: get("payGroup").slice(0, 80),
    costCentre: get("costCentre").slice(0, 80),
    allowances,
  };
  return { value, errors };
}

export type CheckLevel = "action" | "warning" | "info";
export type PayCheck = { level: CheckLevel; text: string };
export type PayStatus = "validated" | "warning" | "action_required" | "pending_review";
export const PAY_STATUS: Record<PayStatus, string> = { validated: "Validated", warning: "Warning", action_required: "Action Required", pending_review: "Pending Review" };

/**
 * Compliance summary (spec §8): missing fields and sanity checks. Never a guarantee of compliance:
 * rates aren't compared with an award until an award library is connected.
 */
export function payChecks(input: { hourlyRate: number | null; employmentType: string | null; conditions: PayConditions }): { status: PayStatus; checks: PayCheck[] } {
  const c = input.conditions;
  const checks: PayCheck[] = [];
  const add = (level: CheckLevel, text: string) => checks.push({ level, text });
  if (c.rateType === "hourly" && input.hourlyRate === null) add("action", "No base hourly rate. Timesheets and labour cost can't be priced.");
  if (c.rateType === "salary" && c.salary === null) add("action", "Salary selected but no annual salary entered.");
  if (c.rateType === "piecework") add("warning", "Piecework isn't calculated yet. Hours are still priced at the base rate.");
  if ((c.instrument === "award" || c.instrument === "enterprise_agreement") && !c.awardName) add("warning", "An award or agreement is selected but its name is missing.");
  if ((c.instrument === "award" || c.instrument === "enterprise_agreement") && !c.classification) add("warning", "Classification or level is missing.");
  if ((c.instrument === "award" || c.instrument === "enterprise_agreement") && !c.awardEffective) add("warning", "Award effective date is missing.");
  if (input.employmentType === "casual" && c.casualLoading === null) add("warning", "Casual employee with no casual loading entered. Check the loading isn't missing or applied twice.");
  if (input.employmentType && input.employmentType !== "casual" && c.casualLoading) add("warning", "Casual loading is set on a person who isn't casual.");
  if ((c.hoursPattern === "fixed" || c.hoursPattern === "rotating") && c.weeklyHours === null) add("warning", "Contracted weekly hours are missing for a fixed or rotating pattern.");
  if (c.weeklyHours !== null && c.daysPerWeek !== null && c.daysPerWeek > 0 && c.weeklyHours / c.daysPerWeek > 12)
    add("warning", "More than 12 hours a day on average. Check the weekly hours and days.");
  if (!c.costCentre) add("info", "No cost centre set.");
  const awardBased = c.instrument === "award" || c.instrument === "enterprise_agreement";
  if (awardBased) add("info", "Rates aren't compared with the award yet. An award library hasn't been connected, so this is a data check only, not a compliance guarantee.");
  const status: PayStatus = checks.some((x) => x.level === "action") ? "action_required" : checks.some((x) => x.level === "warning") ? "warning" : awardBased ? "pending_review" : "validated";
  return { status, checks };
}

/** Labels for the change history; keys are flat so each change reads as one line. */
export const PAY_FIELD_LABELS: Record<string, string> = {
  payInstrument: "Award or agreement type",
  payAward: "Award or agreement",
  payClassification: "Classification",
  payAwardEffective: "Award effective date",
  payRateType: "Rate type",
  paySalary: "Annual salary",
  payCasualLoading: "Casual loading %",
  payHoursPattern: "Ordinary hours pattern",
  payWeeklyHours: "Contracted weekly hours",
  payDays: "Days per week",
  payMinEngagement: "Minimum engagement (h)",
  paySchedule: "Pay schedule",
  payGroup: "Pay group",
  payCostCentre: "Cost centre",
  payAllowances: "Allowances",
};

/** The conditions as flat, readable values for the change history. */
export function flattenConditions(c: PayConditions): Record<string, string | number | null> {
  return {
    payInstrument: INSTRUMENTS[c.instrument],
    payAward: c.awardName || null,
    payClassification: c.classification || null,
    payAwardEffective: c.awardEffective || null,
    payRateType: RATE_TYPES[c.rateType],
    paySalary: c.salary,
    payCasualLoading: c.casualLoading,
    payHoursPattern: HOURS_PATTERNS[c.hoursPattern],
    payWeeklyHours: c.weeklyHours,
    payDays: c.daysPerWeek,
    payMinEngagement: c.minEngagementHours,
    paySchedule: PAY_SCHEDULES[c.paySchedule],
    payGroup: c.payGroup || null,
    payCostCentre: c.costCentre || null,
    payAllowances: c.allowances.length ? c.allowances.map((a) => `${a.name} $${a.amount} ${ALLOWANCE_FREQUENCIES[a.frequency].toLowerCase()}`).join("; ") : null,
  };
}
