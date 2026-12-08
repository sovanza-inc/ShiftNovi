// People → Payroll tab rules (lead spec, Payroll tab §3–4). Pure: pay categories, their payroll mappings and statuses.
// Rates come from Pay Conditions and are never edited here; mappings can be company-wide defaults or per-person overrides.

export type MappingStatus = "mapped" | "not_mapped" | "mapping_required" | "invalid";
export const MAPPING_STATUS: Record<MappingStatus, string> = { mapped: "Mapped", not_mapped: "Not Mapped", mapping_required: "Mapping Required", invalid: "Invalid Mapping" };

/** Pay categories every person can have. Penalties and allowances get rates once the pay rules engine lands. */
export const PAY_CATEGORIES = [
  { key: "ordinary", label: "Ordinary Hours", multiplier: 1, inUse: true, suggested: "Ordinary Time" },
  { key: "ot15", label: "Overtime 1.5x", multiplier: 1.5, inUse: true, suggested: "Overtime 1.5" },
  { key: "ot20", label: "Overtime 2.0x", multiplier: 2, inUse: true, suggested: "Overtime 2.0" },
  { key: "saturday", label: "Saturday Penalty", multiplier: null, inUse: false, suggested: "Saturday Earnings" },
  { key: "sunday", label: "Sunday Penalty", multiplier: null, inUse: false, suggested: "Sunday Earnings" },
  { key: "public_holiday", label: "Public Holiday", multiplier: null, inUse: false, suggested: "Public Holiday" },
] as const;
export type PayCategoryKey = (typeof PAY_CATEGORIES)[number]["key"] | `leave:${string}`;

export type CategoryRow = {
  key: string;
  label: string;
  rate: string;
  mapping: string | null;
  source: "person" | "company" | "leave type" | null;
  status: MappingStatus;
};

const money = (n: number) => `$${n.toFixed(2)}/hour`;

/**
 * The person's pay categories with the mapping that applies to each:
 * their own override, else the company default (leave types use their payroll code), else none.
 * A category this person is paid under but that has no mapping is "Mapping Required" and blocks export.
 */
export function payCategories(input: {
  hourlyRate: number | null;
  leaveTypes: { id: string; name: string; payrollCode: string | null; paid: boolean }[];
  company: Record<string, string>;
  person: Record<string, string> | null;
}): CategoryRow[] {
  const pick = (key: string, fallback: string | null, fallbackSource: CategoryRow["source"]) => {
    const own = input.person?.[key]?.trim();
    if (own) return { mapping: own, source: "person" as const };
    const co = input.company[key]?.trim();
    if (co) return { mapping: co, source: "company" as const };
    return fallback ? { mapping: fallback, source: fallbackSource } : { mapping: null, source: null };
  };
  const base = PAY_CATEGORIES.map((c) => {
    const m = pick(c.key, null, null);
    const rate = c.multiplier && input.hourlyRate !== null ? money(input.hourlyRate * c.multiplier) : c.multiplier ? "Set a base rate in Pay Conditions" : "Configured in Pay Conditions";
    const status: MappingStatus = m.mapping ? "mapped" : c.inUse && input.hourlyRate !== null ? "mapping_required" : "not_mapped";
    return { key: c.key, label: c.label, rate, ...m, status };
  });
  const leave = input.leaveTypes.map((l) => {
    const m = pick(`leave:${l.id}`, l.payrollCode, "leave type");
    return {
      key: `leave:${l.id}`,
      label: l.name,
      rate: l.paid ? (input.hourlyRate !== null ? money(input.hourlyRate) : "Applicable rate") : "Unpaid",
      ...m,
      status: (m.mapping ? "mapped" : "mapping_required") as MappingStatus,
    };
  });
  return [...base, ...leave];
}

/** Exports stay blocked while any category this person is paid under needs a mapping (§4). */
export const exportBlocked = (rows: CategoryRow[]) => rows.some((r) => r.status === "mapping_required" || r.status === "invalid");

/** Clean a submitted mapping table: trimmed, short, only known keys, empty means "use the default". */
export function cleanMappings(entries: [string, string][], allowedKeys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of entries) {
    const val = v.trim().slice(0, 80);
    if (val && allowedKeys.includes(k)) out[k] = val;
  }
  return out;
}

export type ExportReadiness = { ready: boolean; label: string; detail: string };

/** Whether a person's hours can go to payroll: not excluded, has a payroll ID, and no pay category needs a mapping. */
export function exportReadiness(p: { excluded: boolean; externalId: string | null; rows: CategoryRow[] }): ExportReadiness {
  if (p.excluded) return { ready: false, label: "Excluded", detail: "Excluded from payroll exports" };
  if (!p.externalId?.trim()) return { ready: false, label: "Blocked", detail: "No payroll employee ID" };
  const need = p.rows.filter((r) => r.status === "mapping_required" || r.status === "invalid").map((r) => r.label);
  if (need.length) return { ready: false, label: "Blocked", detail: `Mapping needed: ${need.join(", ")}` };
  return { ready: true, label: "Ready", detail: "" };
}
