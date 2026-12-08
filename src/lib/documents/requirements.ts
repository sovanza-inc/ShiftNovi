// Required documents for rostering (lead spec D7): decide, for one shift, which of a person's required documents
// are missing, expired or rejected. Pure, so it is shared by the roster page, the shift actions and the tests.

export type Requirement = {
  id: string;
  name: string;
  categoryId: string;
  /** When set, the document's type or name must match (case-insensitive). */
  docType: string | null;
  scope: "all" | "site" | "role";
  siteId: string | null;
  role: string | null;
  mode: "warn" | "block";
};
export type DocFact = { categoryId: string; name: string; docType: string | null; expiryDate: string | null; verification: string };
export type ShiftFact = { siteId: string; role: string | null; /** The shift's local day, YYYY-MM-DD. */ day: string };
export type Issue = { requirementId: string; name: string; mode: "warn" | "block"; reason: "missing" | "expired" | "rejected"; detail: string };

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/** A requirement only applies to the duties it names: every shift, one site, or one shift role. */
export function appliesTo(req: Requirement, shift: ShiftFact) {
  if (req.scope === "all") return true;
  if (req.scope === "site") return req.siteId === shift.siteId;
  return norm(req.role) !== "" && norm(req.role) === norm(shift.role);
}

/** Does this document count towards the requirement? Same category, and the type or name matches when one is given. */
export function matches(req: Requirement, doc: DocFact) {
  if (doc.categoryId !== req.categoryId) return false;
  const want = norm(req.docType);
  if (!want) return true;
  return norm(doc.docType) === want || norm(doc.name) === want || norm(doc.name).includes(want);
}

const day = (ymd: string) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));

/**
 * The requirements this person doesn't meet on the shift's day. A document meets it when it matches, isn't rejected
 * and hasn't expired by that day (a verification still pending counts as held). Reasons, most specific first:
 * a held-but-expired document is "expired", a rejected one "rejected", otherwise "missing".
 */
export function unmetRequirements(reqs: Requirement[], docs: DocFact[], shift: ShiftFact): Issue[] {
  const out: Issue[] = [];
  for (const req of reqs) {
    if (!appliesTo(req, shift)) continue;
    const have = docs.filter((d) => matches(req, d));
    if (have.some((d) => d.verification !== "rejected" && (!d.expiryDate || d.expiryDate >= shift.day))) continue;
    const base = { requirementId: req.id, name: req.name, mode: req.mode };
    const expired = have.filter((d) => d.verification !== "rejected" && d.expiryDate && d.expiryDate < shift.day);
    if (expired.length) {
      const latest = expired
        .map((d) => d.expiryDate!)
        .sort()
        .at(-1)!;
      out.push({ ...base, reason: "expired", detail: `${req.name} expired on ${day(latest)}` });
    } else if (have.length) out.push({ ...base, reason: "rejected", detail: `${req.name} was rejected` });
    else out.push({ ...base, reason: "missing", detail: `${req.name} is missing` });
  }
  return out;
}

export const blocking = (issues: Issue[]) => issues.filter((i) => i.mode === "block");
export const issueText = (issues: Issue[]) => issues.map((i) => i.detail).join("; ");
