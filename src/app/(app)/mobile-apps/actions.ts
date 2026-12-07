"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, tenants } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { availableMobileModules, type ClockPolicy, normalisePolicy, OUTSIDE_GEOFENCE, type OutsideGeofence, POLICY_SETTINGS } from "@/lib/mobile";
import { planOf } from "@/lib/nav";
import { requireModule } from "@/lib/modules";

/**
 * Mobile Apps module: organisation-wide clock-in policy, outside-geofence rule and default mobile modules.
 * People on "Use organisation settings" pick these up straight away.
 */
export async function saveMobileDefaults(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  await requireModule(active.tenantId, "mobile-apps");
  const read = (dir: "in" | "out") => Object.fromEntries(POLICY_SETTINGS.map((s) => [s.key, form.get(`${dir}.${s.key}`) === "on"])) as ClockPolicy["in"];
  const policy = normalisePolicy({ in: read("in"), out: read("out"), breaks: form.get("breaks") === "on" });
  const outside = String(form.get("outside")) as OutsideGeofence;
  if (!(outside in OUTSIDE_GEOFENCE)) return { error: "Choose what happens outside a geofence." };

  await withTenant(active.tenantId, async (tx) => {
    const [t] = await tx.select({ planCode: tenants.planCode, location: tenants.locationSettings }).from(tenants).where(eq(tenants.id, active.tenantId));
    const allowed = availableMobileModules(planOf(t.planCode), "employee") as string[];
    const modules = form
      .getAll("modules")
      .map(String)
      .filter((m) => allowed.includes(m));
    await tx
      .update(tenants)
      .set({
        mobileDefaults: { policy, modules: modules as never },
        // Kept in step with Privacy & location's "refuse punches outside the radius".
        locationSettings: { ...t.location, outsidePolicy: outside, restrictToRadius: outside === "prevent" },
      })
      .where(eq(tenants.id, active.tenantId));
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.mobile_apps", entity: "tenant", entityId: active.tenantId, meta: { policy, outside, modules } });
  });
  revalidatePath("/mobile-apps");
  return { ok: "Mobile app settings saved. People using organisation settings get them straight away." };
}
