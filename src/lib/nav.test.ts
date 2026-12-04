import { describe, expect, it } from "vitest";
import { employeeNav, planHas } from "./nav";

const keys = (plan: Parameters<typeof employeeNav>[0]) => employeeNav(plan).flatMap((g) => g.items.map((i) => i.key));

describe("plan-based modules", () => {
  it("includes Forms on Mobile and ZKTeco, not on NFC", () => {
    expect(planHas("zkteco", "forms")).toBe(true);
    expect(planHas("mobile", "forms")).toBe(true);
    expect(planHas("nfc", "forms")).toBe(false);
  });
  it("hides My forms from staff on the NFC plan", () => {
    expect(keys("nfc")).not.toContain("forms");
    expect(keys("zkteco")).toContain("forms");
    expect(keys("nfc")).toContain("my-documents");
  });
});
