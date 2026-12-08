import { describe, expect, it } from "vitest";
import { cleanMappings, exportBlocked, exportReadiness, payCategories } from "./rules";

const leaveTypes = [
  { id: "a", name: "Annual leave", payrollCode: "ANNUAL", paid: true },
  { id: "u", name: "Unpaid leave", payrollCode: null, paid: false },
];

describe("payCategories", () => {
  it("derives rates from the base rate and never edits them", () => {
    const rows = payCategories({ hourlyRate: 36.5, leaveTypes, company: {}, person: null });
    expect(rows.find((r) => r.key === "ot15")?.rate).toBe("$54.75/hour");
    expect(rows.find((r) => r.key === "ot20")?.rate).toBe("$73.00/hour");
    expect(rows.find((r) => r.key === "saturday")?.rate).toBe("Configured in Pay Conditions");
  });

  it("uses person override, then company default, then the leave type's payroll code", () => {
    const rows = payCategories({ hourlyRate: 30, leaveTypes, company: { ordinary: "Ordinary Time", ot15: "OT 1.5" }, person: { ot15: "Overtime (casual)" } });
    expect(rows.find((r) => r.key === "ordinary")).toMatchObject({ mapping: "Ordinary Time", source: "company", status: "mapped" });
    expect(rows.find((r) => r.key === "ot15")).toMatchObject({ mapping: "Overtime (casual)", source: "person" });
    expect(rows.find((r) => r.key === "leave:a")).toMatchObject({ mapping: "ANNUAL", source: "leave type" });
  });

  it("flags categories the person is paid under but that aren't mapped, and blocks export", () => {
    const rows = payCategories({ hourlyRate: 30, leaveTypes, company: {}, person: null });
    expect(rows.find((r) => r.key === "ordinary")?.status).toBe("mapping_required");
    expect(rows.find((r) => r.key === "sunday")?.status).toBe("not_mapped");
    expect(rows.find((r) => r.key === "leave:u")?.status).toBe("mapping_required");
    expect(exportBlocked(rows)).toBe(true);
  });

  it("cleans submitted mappings", () => {
    expect(
      cleanMappings(
        [
          ["ordinary", "  Ordinary Time "],
          ["ot15", ""],
          ["hack", "x"],
        ],
        ["ordinary", "ot15"],
      ),
    ).toEqual({ ordinary: "Ordinary Time" });
  });
});

describe("exportReadiness", () => {
  const mapped = payCategories({ hourlyRate: 30, leaveTypes, company: { ordinary: "OT", ot15: "OT15", ot20: "OT20", "leave:a": "AL", "leave:u": "UL" }, person: null });
  const unmapped = payCategories({ hourlyRate: 30, leaveTypes, company: {}, person: null });
  it("is ready when mapped and has a payroll ID", () => {
    expect(exportReadiness({ excluded: false, externalId: "E1", rows: mapped }).ready).toBe(true);
  });
  it("is blocked without a payroll ID", () => {
    expect(exportReadiness({ excluded: false, externalId: " ", rows: mapped })).toMatchObject({ ready: false, detail: "No payroll employee ID" });
  });
  it("lists the categories that need mapping", () => {
    const r = exportReadiness({ excluded: false, externalId: "E1", rows: unmapped });
    expect(r.ready).toBe(false);
    expect(r.detail).toContain("Ordinary Hours");
  });
  it("reports excluded people before anything else", () => {
    expect(exportReadiness({ excluded: true, externalId: null, rows: unmapped }).label).toBe("Excluded");
  });
});
