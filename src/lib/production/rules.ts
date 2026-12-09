// Production (lead spec: Production module, My Production §7.8, Payroll tab §5). Staff record completed work against a
// production activity (piecework, jobs completed, items packed, areas cleaned, ...), a manager approves it, and approved
// records feed the person's Payroll tab. Quantities are stored in hundredths, rates in cents per unit (two decimals),
// amounts in cents. Pure, so the form, actions and pages share it.

export type ProductionStatus = "submitted" | "approved" | "rejected" | "withdrawn";
export const PRODUCTION_STATUS: Record<ProductionStatus, { label: string; tone: "info" | "success" | "danger" | "neutral" }> = {
  submitted: { label: "Awaiting approval", tone: "info" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};
export const isProductionStatus = (v: string): v is ProductionStatus => v in PRODUCTION_STATUS;

export const MAX_QUANTITY = 100_000;
export const MAX_PHOTOS = 5;
export const MAX_AGE_DAYS = 366;

const isYmd = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const clean = (v: string) => v.trim().replace(/\s+/g, " ");
const decimals = (n: number, dp: number) => Math.abs(n * 10 ** dp - Math.round(n * 10 ** dp)) < 1e-6;

/** "12.5" -> 1250. */
export const toHundredths = (qty: number) => Math.round(qty * 100);
/** 1250 -> "12.5". */
export const qtyText = (hundredths: number) => (hundredths / 100).toLocaleString("en-AU", { maximumFractionDigits: 2 });

/** Earnings in cents for a quantity (hundredths) at a rate (cents per unit). No rate means the work isn't paid by the piece. */
export const earningsCents = (hundredths: number, rateCents: number | null) => (rateCents === null ? 0 : Math.round((hundredths / 100) * rateCents));

export type ActivityInput = { name: string; unit: string; rate: string };
export type ActivityValue = { name: string; unit: string; rateCents: number | null };

/** An activity: what is counted (unit) and an optional rate in dollars per unit, up to 4 decimals. */
export function parseActivity(i: ActivityInput): { value: ActivityValue } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const name = clean(i.name);
  if (name.length < 2 || name.length > 60) errors.name = "Use 2 to 60 characters for the activity name.";
  const unit = clean(i.unit).toLowerCase();
  if (unit.length < 1 || unit.length > 20) errors.unit = "Say what is counted, for example units, rooms or items (up to 20 characters).";
  let rateCents: number | null = null;
  if (i.rate.trim() !== "") {
    const dollars = Number(i.rate);
    if (!Number.isFinite(dollars) || dollars < 0 || dollars > 10_000) errors.rate = "Enter the rate in dollars per unit, for example 2.35.";
    else if (!decimals(dollars, 4)) errors.rate = "Use at most four decimal places.";
    else rateCents = Math.round(dollars * 10_000) / 100;
  }
  if (Object.keys(errors).length) return { errors };
  return { value: { name, unit, rateCents } };
}

export type RecordInput = { activityId: string; date: string; quantity: string; jobRef: string; note: string };
export type RecordValue = { activityId: string; date: string; hundredths: number; jobRef: string; note: string };

export function parseRecord(i: RecordInput, today: string): { value: RecordValue } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!/^[0-9a-f-]{36}$/.test(i.activityId)) errors.activityId = "Choose the production activity.";
  if (!isYmd(i.date)) errors.date = "Enter the date the work was done.";
  else if (i.date > today) errors.date = "The date can't be in the future.";
  else if (daysBetween(i.date, today) > MAX_AGE_DAYS) errors.date = "That's more than a year ago. Ask your manager to add it.";
  const qty = Number(i.quantity);
  if (i.quantity.trim() === "" || !Number.isFinite(qty) || qty <= 0) errors.quantity = "Enter the quantity completed.";
  else if (qty > MAX_QUANTITY) errors.quantity = `Quantities can be up to ${MAX_QUANTITY.toLocaleString("en-AU")}.`;
  else if (!decimals(qty, 2)) errors.quantity = "Use at most two decimal places.";
  const jobRef = clean(i.jobRef);
  if (jobRef.length > 60) errors.jobRef = "Keep the job or task reference to 60 characters.";
  const note = i.note.trim();
  if (note.length > 300) errors.note = "Keep the note to 300 characters.";
  if (Object.keys(errors).length) return { errors };
  return { value: { activityId: i.activityId, date: i.date, hundredths: toHundredths(qty), jobRef, note } };
}

type Comparable = { employeeId: string; activityId: string; date: string; hundredths: number; jobRef: string; status: ProductionStatus };

/** The same person, activity, day, job reference and quantity again, unless the earlier record was rejected or withdrawn. */
export const isDuplicateRecord = (c: Omit<Comparable, "status">, existing: Comparable[]) =>
  existing.some(
    (r) =>
      (r.status === "submitted" || r.status === "approved") &&
      r.employeeId === c.employeeId &&
      r.activityId === c.activityId &&
      r.date === c.date &&
      r.hundredths === c.hundredths &&
      r.jobRef.toLowerCase() === c.jobRef.toLowerCase(),
  );

/** A prompt for the reviewer when a quantity is far above this person's usual for the activity. Never rejects anything. */
export function usualAlert(hundredths: number, others: number[], unit: string): string | null {
  if (others.length < 3) return null;
  const avg = others.reduce((n, x) => n + x, 0) / others.length;
  return hundredths > avg * 3 ? `About ${Math.round(hundredths / avg)}× this person's usual (${qtyText(Math.round(avg))} ${unit}).` : null;
}

/** Approved quantity and earnings, kept separate by unit so different measurements are never added together. */
export function summariseApproved(rows: { status: ProductionStatus; unit: string; hundredths: number; amountCents: number }[]) {
  const by = new Map<string, { unit: string; hundredths: number; cents: number; count: number }>();
  for (const r of rows) {
    if (r.status !== "approved") continue;
    const cur = by.get(r.unit) ?? { unit: r.unit, hundredths: 0, cents: 0, count: 0 };
    cur.hundredths += r.hundredths;
    cur.cents += r.amountCents;
    cur.count += 1;
    by.set(r.unit, cur);
  }
  const units = [...by.values()].sort((a, b) => a.unit.localeCompare(b.unit));
  return { units, records: units.reduce((n, u) => n + u.count, 0), cents: units.reduce((n, u) => n + u.cents, 0) };
}

export function totals(rows: { status: ProductionStatus; amountCents: number }[]) {
  const by = (s: ProductionStatus) => {
    const list = rows.filter((r) => r.status === s);
    return { count: list.length, cents: list.reduce((n, r) => n + r.amountCents, 0) };
  };
  return { submitted: by("submitted"), approved: by("approved"), rejected: by("rejected") };
}

/** Rejecting needs a reason, so the person knows what to fix. */
export const decisionError = (decision: "approved" | "rejected", note: string) => (decision === "rejected" && note.trim().length < 3 ? "Add a short reason so the person knows what to fix." : null);
