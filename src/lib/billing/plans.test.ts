import { describe, expect, it } from "vitest";
import { normaliseOrder, quote } from "./plans";

describe("quote", () => {
  it("prices the NFC plan with payroll and cards (mockup W2A1: $50/month)", () => {
    const q = quote({ plan: "nfc", cycle: "monthly", people: 10, payroll: true, nfcCards: 0 });
    expect(q.monthlyCents).toBe(5000);
    expect(q.dueTodayCents).toBe(5000);
    const withCards = quote({ plan: "nfc", cycle: "monthly", people: 10, payroll: false, nfcCards: 4 });
    expect(withCards.oneOffCents).toBe(1200);
    expect(withCards.dueTodayCents).toBe(3000 + 1200);
  });

  it("charges nothing today during the Mobile trial (mockup W2A2: $80/month after)", () => {
    const q = quote({ plan: "mobile", cycle: "monthly", people: 10, payroll: true });
    expect(q.trial).toBe(true);
    expect(q.dueTodayCents).toBe(0);
    expect(q.recurringCents).toBe(8000);
  });

  it("adds hardware once ($90 + $650 = $740 today; the W2A3 mockup shows $760, a sum error)", () => {
    const q = quote({ plan: "zkteco", cycle: "monthly", people: 10, payroll: false, device: "facedepot_4a", devices: 1 });
    expect(q.recurringCents).toBe(9000);
    expect(q.dueTodayCents).toBe(74000);
  });

  it("gives 10% off a year on annual billing", () => {
    const q = quote({ plan: "nfc", cycle: "annual", people: 10, payroll: false });
    expect(q.discountCents).toBe(3600);
    expect(q.recurringCents).toBe(32400);
  });

  it("enforces the 10-person minimum and drops add-ons a plan doesn't offer", () => {
    const o = normaliseOrder({ plan: "mobile", cycle: "monthly", people: 3, payroll: false, nfcCards: 5, devices: 2 });
    expect(o.people).toBe(10);
    expect(o.nfcCards).toBeUndefined();
    expect(o.devices).toBeUndefined();
  });
});
