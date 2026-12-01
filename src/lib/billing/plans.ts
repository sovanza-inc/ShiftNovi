// Plans and pricing from the lead spec (W2, W2A1–A3). Pure, so the set-up pages, checkout and invoices share one calculation.
// All amounts are AUD cents, excluding GST. Prices are placeholders ($3 / $6 / $9) until the lead confirms costs.
import type { PlanCode } from "@/lib/nav";

export type BillingCycle = "monthly" | "annual";
export type DeviceModel = keyof typeof DEVICES;

export const MIN_PEOPLE = 10;
export const MAX_PEOPLE = 5000;
export const PAYROLL_ADDON_CENTS = 200; // per person per month
export const NFC_CARD_CENTS = 300; // one-off, per card
export const ANNUAL_DISCOUNT = 0.1;
export const GST_RATE = 0.1;
/** Mobile Apps is the only plan with a free trial. The written spec says 1 month; the mockup says 7 days (open question). */
export const TRIAL_MONTHS = 1;

export const PLANS: Record<PlanCode, { name: string; tagline: string; cents: number; features: string[]; included: string[]; trial: boolean }> = {
  nfc: {
    name: "NFC Clock-In",
    tagline: "Simple, secure clock-in and out with NFC wall tags.",
    cents: 300,
    features: ["NFC wall tag clock-in/out", "Real-time attendance & timesheets", "Rostering & shift management", "Leave & availability", "Reports & exports"],
    included: [
      "NFC clock-in/out (card or mobile)",
      "Time & attendance tracking",
      "Rostering & shift management",
      "Leave & availability",
      "Real-time attendance & reports",
      "Software support",
      "Payroll (optional)",
    ],
    trial: false,
  },
  mobile: {
    name: "Mobile Apps",
    tagline: "Clock in, view rosters and manage shifts from anywhere.",
    cents: 600,
    features: ["Mobile apps (iOS & Android)", "GPS / geofence clock-in (optional)", "Rostering & shift management", "Leave & availability", "Real-time attendance & reports"],
    included: [
      "Mobile apps (iOS & Android)",
      "GPS / geofence clock-in (optional)",
      "Rostering & shift scheduling",
      "Time & attendance tracking",
      "Leave & availability",
      "Real-time attendance & reports",
      "Software support",
      "Payroll (optional)",
    ],
    trial: true,
  },
  zkteco: {
    name: "ZKTeco + Mobile Apps",
    tagline: "Advanced workforce management with ZKTeco hardware and mobile access.",
    cents: 900,
    features: [
      "ZKTeco biometric devices (fingerprint, face or card)",
      "Mobile apps (iOS & Android)",
      "Real-time attendance & timesheets",
      "Rostering & shift management",
      "Leave, approvals & reports",
    ],
    included: [
      "ZKTeco device + mobile apps",
      "Facial recognition, fingerprint, RFID, PIN (and palm on V4L Pro)",
      "Time & attendance tracking",
      "Rostering & shift scheduling",
      "Leave & availability",
      "Real-time attendance & reports",
      "Software & hardware support",
      "Payroll (optional)",
    ],
    trial: false,
  },
};

export const DEVICES = {
  facedepot_4a: { name: "FaceDepot 4A", detail: "Face, fingerprint, card & PIN", cents: 65000 },
  speedface_v4l_pro: { name: "SpeedFace V4L Pro", detail: "Face, fingerprint, card, PIN & palm", cents: 65000 },
} as const;

export type Order = {
  plan: PlanCode;
  cycle: BillingCycle;
  people: number;
  payroll: boolean;
  /** NFC plan only. */
  nfcCards?: number;
  /** ZKTeco plan only. */
  device?: DeviceModel;
  devices?: number;
};

export type Line = { description: string; quantity: number; unitCents: number; amountCents: number; recurring: boolean };

export type Quote = {
  lines: Line[];
  /** Per month, before any annual discount. */
  monthlyCents: number;
  /** Charged each billing cycle (a year, with 10% off, on annual billing). */
  recurringCents: number;
  discountCents: number;
  oneOffCents: number;
  trial: boolean;
  /** Excluding GST. Nothing recurring is charged today during a free trial. */
  dueTodayCents: number;
};

const clampInt = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number.isFinite(n) ? n : min)));

/** Normalise untrusted input: minimum 10 people, add-ons only on the plans that offer them. */
export function normaliseOrder(o: Order): Order {
  return {
    plan: o.plan,
    cycle: o.cycle === "annual" ? "annual" : "monthly",
    people: clampInt(o.people, MIN_PEOPLE, MAX_PEOPLE),
    payroll: Boolean(o.payroll),
    ...(o.plan === "nfc" ? { nfcCards: clampInt(o.nfcCards ?? 0, 0, MAX_PEOPLE) } : {}),
    ...(o.plan === "zkteco" ? { device: o.device && o.device in DEVICES ? o.device : "facedepot_4a", devices: clampInt(o.devices ?? 1, 1, 100) } : {}),
  };
}

export function quote(input: Order): Quote {
  const o = normaliseOrder(input);
  const plan = PLANS[o.plan];
  const months = o.cycle === "annual" ? 12 : 1;
  const lines: Line[] = [];
  const recurring = (description: string, unit: number) => lines.push({ description, quantity: o.people, unitCents: unit * months, amountCents: unit * months * o.people, recurring: true });
  recurring(`${plan.name} × ${o.people} people`, plan.cents);
  if (o.payroll) recurring(`Payroll add-on × ${o.people} people`, PAYROLL_ADDON_CENTS);
  if (o.nfcCards) lines.push({ description: `NFC cards × ${o.nfcCards}`, quantity: o.nfcCards, unitCents: NFC_CARD_CENTS, amountCents: NFC_CARD_CENTS * o.nfcCards, recurring: false });
  if (o.device && o.devices) {
    const d = DEVICES[o.device];
    lines.push({ description: `Hardware · ${o.devices} × ${d.name}`, quantity: o.devices, unitCents: d.cents, amountCents: d.cents * o.devices, recurring: false });
  }

  const monthlyCents = (plan.cents + (o.payroll ? PAYROLL_ADDON_CENTS : 0)) * o.people;
  const gross = monthlyCents * months;
  const discountCents = o.cycle === "annual" ? Math.round(gross * ANNUAL_DISCOUNT) : 0;
  const recurringCents = gross - discountCents;
  const oneOffCents = lines.filter((l) => !l.recurring).reduce((s, l) => s + l.amountCents, 0);
  return { lines, monthlyCents, recurringCents, discountCents, oneOffCents, trial: plan.trial, dueTodayCents: (plan.trial ? 0 : recurringCents) + oneOffCents };
}

export const gstOn = (cents: number) => Math.round(cents * GST_RATE);

export function fmtAud(cents: number) {
  return `$${(cents / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
