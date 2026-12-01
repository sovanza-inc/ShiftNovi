import "server-only";
import { count, eq, isNotNull, and } from "drizzle-orm";
import { sequential, type Tx } from "@/db";
import { devices, employees, sites, tenants } from "@/db/schema";
import { isValidAbn } from "@/lib/abn";
import { planOf } from "@/lib/nav";
import { locationSettings } from "@/lib/settings";

// Dashboard Set Up Guide (G1–G5). Each step's "done" is read from real data, so the guide never claims more than is set up.

export const SETUP_STEPS = ["org", "sites", "people", "clockin", "payroll"] as const;
export type SetupStepId = (typeof SETUP_STEPS)[number];

export type SetupStep = { id: SetupStepId; title: string; detail: string; done: boolean; skipped: boolean; href: string; cta: string; note?: string; skippable: boolean };

export async function loadSetupGuide(tx: Tx, tenantId: string) {
  const [[t], [siteCount], [geoSites], [people], [deviceCount]] = await sequential([
    tx.select().from(tenants).where(eq(tenants.id, tenantId)),
    tx.select({ n: count() }).from(sites).where(isNotNull(sites.address)),
    tx
      .select({ n: count() })
      .from(sites)
      .where(and(isNotNull(sites.latitude), isNotNull(sites.longitude))),
    tx.select({ n: count() }).from(employees),
    tx.select({ n: count() }).from(devices),
  ]);
  const plan = planOf(t.planCode);
  const skipped = new Set(t.setupGuide.skipped ?? []);
  const location = locationSettings(t.locationSettings);

  const clockin: Pick<SetupStep, "done" | "href" | "note"> =
    plan === "zkteco"
      ? { done: deviceCount.n > 0, href: "/devices", note: "Connect a ZKTeco terminal, or set up mobile clock-in." }
      : plan === "mobile"
        ? { done: location.enabled && geoSites.n > 0, href: "/sites", note: "Set a geofence on a site so people can clock in from their phone." }
        : { done: false, href: "/sites", note: "NFC tag set-up arrives with the NFC module. Skip this step for now." };

  const steps: SetupStep[] = [
    {
      id: "org",
      title: "Organisation Details",
      detail: "Enter your organisation details to set up your workspace.",
      done: Boolean(t.abn && isValidAbn(t.abn) && t.name.trim()),
      href: "/settings",
      cta: "Edit details",
      skippable: false,
    },
    {
      id: "sites",
      title: "Set Up Sites & Locations",
      detail: "Add one or more locations and set the time zone for each site.",
      done: siteCount.n > 0,
      href: "/sites",
      cta: "Add Locations",
      skippable: false,
    },
    { id: "people", title: "Add People", detail: "Create people profiles or import your workforce.", done: people.n > 0, href: "/people/new", cta: "Add People", skippable: false },
    { id: "clockin", title: "Configure Clock-In", detail: "Set up NFC tags, mobile apps or ZKTeco devices.", ...clockin, cta: "Set Up Clock-In", skipped: false, skippable: true },
    {
      id: "payroll",
      title: "Payroll Integration",
      detail: "Connect Xero, MYOB or QuickBooks to export payroll.",
      done: false,
      href: "/integrations",
      cta: "Set Up Payroll",
      note: t.payrollAddon ? "Payroll connections arrive with the payroll integrations. Skip this step for now." : "Payroll isn't in your plan. Add it any time.",
      skippable: true,
    },
  ].map((s) => ({ ...s, skipped: !s.done && skipped.has(s.id) }) as SetupStep);

  const finished = steps.filter((s) => s.done || s.skipped).length;
  return {
    steps,
    done: steps.filter((s) => s.done).length,
    finished,
    complete: finished === steps.length,
    dismissed: Boolean(t.setupGuide.dismissed),
    org: { name: t.name, abn: t.abn, address: t.address, logoUrl: t.logoFileId ? `/files/${t.logoFileId}` : null },
  };
}
export type SetupGuideData = Awaited<ReturnType<typeof loadSetupGuide>>;
