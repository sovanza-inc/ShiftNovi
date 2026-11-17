"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db";
import { auditLog, sites } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";

export type GeofenceState = { error?: string; ok?: string };

/** O2: a site's address, centre point, clock-in radius and labour budget. */
export async function saveGeofence(siteId: string, _prev: GeofenceState, form: FormData): Promise<GeofenceState> {
  const { user, active } = await requireRole("admin");
  const parsed = z
    .object({
      address: z.string().trim().max(200),
      lat: z.coerce.number().min(-44).max(-9, "Sites must be in Australia."),
      lng: z.coerce.number().min(112).max(154, "Sites must be in Australia."),
      radiusM: z.coerce.number().int().min(50, "The radius must be at least 50 m; GPS isn't precise enough below that.").max(2000, "Keep the radius under 2 km."),
      budgetHours: z.coerce.number().int().min(0).max(100_000).optional().or(z.literal("")),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const values = {
    address: v.address || null,
    latitude: v.lat.toFixed(6),
    longitude: v.lng.toFixed(6),
    radiusM: v.radiusM,
    budgetHours: v.budgetHours === "" || v.budgetHours == null ? null : v.budgetHours,
  };
  const found = await withTenant(active.tenantId, async (tx) => {
    const updated = await tx.update(sites).set(values).where(eq(sites.id, siteId)).returning({ id: sites.id });
    if (!updated.length) return false;
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "site.geofence", entity: "site", entityId: siteId, meta: values });
    return true;
  });
  if (!found) return { error: "Site not found." };
  revalidatePath("/sites", "layout");
  revalidatePath("/me/clock");
  return { ok: "Geofence saved. It applies to the next clock-in." };
}
