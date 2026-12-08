// Expenses (lead spec: Expenses module, Payroll tab §6, My Expenses §7.6). Pure, so the form, actions and pages share it.

export const STANDARD_CATEGORIES = ["Meals", "Accommodation", "Parking", "Tolls", "Business purchases", "Equipment and supplies", "Travel", "Other"];

export type ClaimStatus = "submitted" | "approved" | "rejected" | "withdrawn";
export const CLAIM_STATUS: Record<ClaimStatus, { label: string; tone: "info" | "success" | "danger" | "neutral" }> = {
  submitted: { label: "Awaiting approval", tone: "info" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "danger" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
};
export const isClaimStatus = (v: string): v is ClaimStatus => v in CLAIM_STATUS;

export const MAX_AMOUNT = 10_000;
export const MAX_RECEIPTS = 5;
/** Claims can be for something up to a year old. */
export const MAX_AGE_DAYS = 366;

const isYmd = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export type ClaimInput = { categoryId: string; amount: string; spentOn: string; merchant: string; description: string };

/** Check a new claim. Returns the clean values or a message per field. `today` is the workspace's current date. */
export function parseClaim(
  input: ClaimInput,
  today: string,
): { value: { categoryId: string; amountCents: number; spentOn: string; merchant: string; description: string } } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!/^[0-9a-f-]{36}$/.test(input.categoryId)) errors.categoryId = "Choose a category.";
  const amount = Number(input.amount);
  const cents = Math.round(amount * 100);
  if (input.amount.trim() === "" || !Number.isFinite(amount) || amount <= 0) errors.amount = "Enter the amount you spent.";
  else if (amount > MAX_AMOUNT) errors.amount = `Claims can be up to $${MAX_AMOUNT.toLocaleString("en-AU")}. Split larger ones or ask your manager.`;
  else if (Math.abs(amount * 100 - cents) > 1e-6) errors.amount = "Use dollars and cents, for example 24.50.";
  if (!isYmd(input.spentOn)) errors.spentOn = "Enter the date you spent it.";
  else if (input.spentOn > today) errors.spentOn = "The date can't be in the future.";
  else if (daysBetween(input.spentOn, today) > MAX_AGE_DAYS) errors.spentOn = "That's more than a year ago. Ask your manager to add it.";
  const description = input.description.trim().replace(/\s+/g, " ");
  if (description.length < 3) errors.description = "Say what it was for.";
  else if (description.length > 200) errors.description = "Keep it to 200 characters.";
  const merchant = input.merchant.trim().replace(/\s+/g, " ");
  if (merchant.length > 80) errors.merchant = "Keep it to 80 characters.";
  if (Object.keys(errors).length) return { errors };
  return { value: { categoryId: input.categoryId, amountCents: cents, spentOn: input.spentOn, merchant, description } };
}

type Comparable = { employeeId: string; categoryId: string; amountCents: number; spentOn: string; status: ClaimStatus };

/** The same person claiming the same amount, category and date again (unless the earlier one was rejected or withdrawn). */
export const isDuplicate = (candidate: Omit<Comparable, "status">, existing: Comparable[]) =>
  existing.some(
    (c) =>
      (c.status === "submitted" || c.status === "approved") &&
      c.employeeId === candidate.employeeId &&
      c.categoryId === candidate.categoryId &&
      c.amountCents === candidate.amountCents &&
      c.spentOn === candidate.spentOn,
  );

export const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Count and total (cents) of the claims with a given status. */
export function totals(claims: { status: ClaimStatus; amountCents: number }[]) {
  const by = (s: ClaimStatus) => {
    const list = claims.filter((c) => c.status === s);
    return { count: list.length, cents: list.reduce((n, c) => n + c.amountCents, 0) };
  };
  return { submitted: by("submitted"), approved: by("approved"), rejected: by("rejected") };
}

/** A decision needs a reason when rejecting, so the person knows what to fix. */
export const decisionError = (decision: "approved" | "rejected", note: string) => (decision === "rejected" && note.trim().length < 3 ? "Add a short reason so the person knows why." : null);
