// Mobile app access and clock-in policies (lead spec: People → Clock-In & Access, Mobile plan §3–9).
// Organisation defaults live in the Mobile Apps module; a person either inherits them or has custom settings. Pure.
import { planHas, type PlanCode } from "@/lib/nav";

export type ActionPolicy = { gps: boolean; geofence: boolean; photo: boolean; offline: boolean };
export type ClockPolicy = { in: ActionPolicy; out: ActionPolicy; breaks: boolean };
export type OutsideGeofence = "prevent" | "warn" | "flag";
export type MobileDefaults = { policy: ClockPolicy; modules: MobileModuleKey[] };

export const POLICY_SETTINGS: { key: keyof ActionPolicy; label: string; help: string }[] = [
  { key: "gps", label: "GPS location capture", help: "Records location at the moment of the action, never continuously." },
  { key: "geofence", label: "Geofence validation", help: "Checks the person is inside the site boundary (needs GPS)." },
  { key: "photo", label: "Photo verification", help: "Takes a photo with the action. No facial recognition." },
  { key: "offline", label: "Offline clocking", help: "Records without internet and syncs later (mobile app)." },
];

/** Outside-geofence rule (§5.2), stored with the location settings so Privacy & location and Mobile Apps agree. */
export const outsidePolicy = (s: { restrictToRadius: boolean; outsidePolicy?: OutsideGeofence }): OutsideGeofence => s.outsidePolicy ?? (s.restrictToRadius ? "prevent" : "flag");

export const OUTSIDE_GEOFENCE: Record<OutsideGeofence, string> = {
  prevent: "Prevent clocking",
  warn: "Allow with a warning",
  flag: "Allow but flag for manager review",
};

/** Mobile modules (§7.1), the sidebar module that must be in the plan, and person types that can't use them. */
export const MOBILE_MODULES = {
  clock: { label: "Clock-In / Clock-Out", module: null, notFor: ["visitor"] },
  roster: { label: "Roster", module: "roster", notFor: ["visitor"] },
  timesheets: { label: "Timesheets", module: "timesheets", notFor: ["visitor", "student", "volunteer"] },
  leave: { label: "Leave", module: "leave", notFor: ["visitor", "contractor", "labour_hire", "student", "volunteer"] },
  expenses: { label: "Expenses", module: "expenses", notFor: ["visitor", "volunteer"] },
  mileage: { label: "Mileage", module: "mileage", notFor: ["visitor", "volunteer"] },
  production: { label: "Production", module: "production", notFor: ["visitor", "volunteer", "student"] },
  messaging: { label: "Messaging", module: "messaging", notFor: [] },
  tasks: { label: "Tasks", module: "tasks", notFor: ["visitor"] },
  forms: { label: "Forms", module: "forms", notFor: [] },
  documents: { label: "Documents", module: null, notFor: [] },
} as const satisfies Record<string, { label: string; module: string | null; notFor: readonly string[] }>;
export type MobileModuleKey = keyof typeof MOBILE_MODULES;

const ALL_ON: ActionPolicy = { gps: true, geofence: true, photo: false, offline: false };
export const DEFAULT_MOBILE: MobileDefaults = {
  policy: { in: { ...ALL_ON }, out: { ...ALL_ON }, breaks: true },
  modules: ["clock", "roster", "timesheets", "leave", "forms", "documents"],
};

/** Stored organisation defaults merged over the built-in ones (missing keys fall back). */
export function mobileDefaults(stored: Partial<MobileDefaults> | null | undefined): MobileDefaults {
  const p = stored?.policy;
  return {
    policy: { in: { ...DEFAULT_MOBILE.policy.in, ...p?.in }, out: { ...DEFAULT_MOBILE.policy.out, ...p?.out }, breaks: p?.breaks ?? DEFAULT_MOBILE.policy.breaks },
    modules: stored?.modules ?? DEFAULT_MOBILE.modules,
  };
}

/** The policy that applies to a person: their custom settings, or the organisation's (§4). */
export const effectivePolicy = (org: MobileDefaults, custom: ClockPolicy | null) => custom ?? org.policy;

/** Geofence validation needs location capture (§5.2: "prevent incompatible settings"). */
export function normalisePolicy(p: ClockPolicy): ClockPolicy {
  const fix = (a: ActionPolicy): ActionPolicy => ({ ...a, geofence: a.gps && a.geofence });
  return { in: fix(p.in), out: fix(p.out), breaks: p.breaks };
}

/** Modules a person may be given: in the plan (and built), suited to their person type (§7). */
export function availableMobileModules(plan: PlanCode, personType: string): MobileModuleKey[] {
  return (Object.keys(MOBILE_MODULES) as MobileModuleKey[]).filter((k) => {
    const m = MOBILE_MODULES[k];
    return (!m.module || planHas(plan, m.module)) && !(m.notFor as readonly string[]).includes(personType);
  });
}

/** The person's modules: their own selection, or the organisation default, always limited to what's available. */
export const effectiveModules = (available: MobileModuleKey[], org: MobileDefaults, own: string[] | null) => available.filter((k) => (own ?? org.modules).includes(k));

export type AppStatus = "not_invited" | "invitation_sent" | "active" | "invitation_expired" | "pending_access" | "access_disabled" | "delivery_failed";
export const APP_STATUS: Record<AppStatus, string> = {
  not_invited: "Not Invited",
  invitation_sent: "Invitation Sent",
  active: "Active",
  invitation_expired: "Invitation Expired",
  pending_access: "Pending Access",
  access_disabled: "Access Disabled",
  delivery_failed: "Delivery Failed",
};

/** §3.4: the status always follows the real account state; it can't be edited. */
export function appStatus(s: {
  mobileAccess: boolean;
  hasLogin: boolean;
  systemAccessDate: string | null;
  today: string;
  invite: { expiresAt: Date; acceptedAt: Date | null; revokedAt: Date | null; deliveryFailed: boolean } | null;
  now?: Date;
}): AppStatus {
  if (!s.mobileAccess) return "access_disabled";
  if (s.hasLogin) return s.systemAccessDate && s.systemAccessDate > s.today ? "pending_access" : "active";
  const inv = s.invite;
  if (!inv || inv.revokedAt) return "not_invited";
  if (inv.deliveryFailed) return "delivery_failed";
  return inv.expiresAt < (s.now ?? new Date()) ? "invitation_expired" : "invitation_sent";
}
