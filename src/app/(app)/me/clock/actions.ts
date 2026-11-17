"use server";

import { randomUUID } from "node:crypto";
import { and, asc, eq, gte, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db";
import { auditLog, consentRecords, punches, sites, tenants } from "@/db/schema";
import { type ClockAction, clockState, geofenceCheck } from "@/lib/attendance/clock";
import { locationConsent, myEmployee } from "@/lib/people/employee";
import { requireRole } from "@/lib/auth/session";
import { locationSettings } from "@/lib/settings";
import { startOfToday } from "@/lib/dates";

export type ClockResult = { ok: true; distance: number } | { ok: false; error: string; distance?: number };

const schema = z.object({
  type: z.enum(["in", "break_start", "break_end", "out"]),
  siteId: z.string().uuid(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100_000),
});

/**
 * EW2: record a punch from the browser. The location is read once, at the tap, and checked here on the server
 * against the site boundary; punches outside it are refused (EW3).
 */
export async function clockPunch(input: { type: ClockAction; siteId: string; lat: number; lng: number; accuracy: number }): Promise<ClockResult> {
  const { user, active } = await requireRole("employee");
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "We couldn't read your location. Refresh it and try again." };
  const v = parsed.data;

  const result = await withTenant(active.tenantId, async (tx): Promise<ClockResult> => {
    const me = await myEmployee(tx, user.id);
    if (!me) return { ok: false, error: "Your login isn't linked to an employee record yet." };
    const [tenant] = await tx.select({ locationSettings: tenants.locationSettings }).from(tenants).where(eq(tenants.id, active.tenantId));
    const settings = locationSettings(tenant.locationSettings);
    if (!settings.enabled) return { ok: false, error: "Clocking in from a browser is turned off for your workspace. Use the site terminal." };
    const consent = await locationConsent(tx, me.e.id);
    if (consent?.decision !== "accepted" || consent.version !== String(settings.noticeVersion)) return { ok: false, error: "Accept the latest location notice before clocking in from this device." };
    const [site] = await tx.select().from(sites).where(eq(sites.id, v.siteId));
    if (!site?.latitude || !site.longitude) return { ok: false, error: "This site has no location set. Use the site terminal instead." };

    const check = geofenceCheck({ lat: v.lat, lng: v.lng, accuracy: v.accuracy }, { lat: Number(site.latitude), lng: Number(site.longitude), radiusM: site.radiusM });
    if (check.tooVague)
      return { ok: false, error: `Your location is only accurate to ${Math.round(v.accuracy)} m. Move near a window or turn on precise location, then refresh.`, distance: check.distance };
    if (!check.inside && settings.restrictToRadius)
      return { ok: false, error: `You're ${check.distance} m from ${site.name}. Clocking in is only allowed within ${site.radiusM} m.`, distance: check.distance };

    // The punch must make sense after what was recorded today (no double clock-in, no break while clocked out).
    const today = await tx
      .select({ type: punches.type })
      .from(punches)
      .where(and(eq(punches.employeeId, me.e.id), gte(punches.punchedAt, startOfToday()), isNull(punches.voidedAt)))
      .orderBy(asc(punches.punchedAt));
    if (!clockState(today).actions.includes(v.type)) return { ok: false, error: "That doesn't match your punches so far today. Refresh the page." };

    const id = randomUUID();
    await tx.insert(punches).values({
      id,
      tenantId: active.tenantId,
      employeeId: me.e.id,
      siteId: site.id,
      punchedAt: new Date(),
      type: v.type,
      source: "web",
      latitude: v.lat.toFixed(6),
      longitude: v.lng.toFixed(6),
      accuracyM: Math.round(v.accuracy),
      // Recorded either way when the radius isn't enforced; outside punches go to the manager for review.
      withinGeofence: check.inside,
      dedupeKey: `web:${id}`,
    });
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: `clock.${v.type}`, entity: "punch", entityId: id, meta: { site: site.name, distance: check.distance } });
    return { ok: true, distance: check.distance };
  });
  if (result.ok) {
    revalidatePath("/me", "layout");
    revalidatePath("/dashboard");
  }
  return result;
}

/** C4: record the employee's answer to the location notice. Declining disables clocking in from the browser. */
export async function recordLocationConsent(decision: "accepted" | "declined" | "withdrawn") {
  const { user, active } = await requireRole("employee");
  await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return;
    const [tenant] = await tx.select({ locationSettings: tenants.locationSettings }).from(tenants).where(eq(tenants.id, active.tenantId));
    const version = String(locationSettings(tenant.locationSettings).noticeVersion);
    await tx.insert(consentRecords).values({ tenantId: active.tenantId, employeeId: me.e.id, kind: "location", noticeVersion: version, decision, channel: "web" });
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: `consent.location_${decision}`, entity: "employee", entityId: me.e.id });
  });
  revalidatePath("/me", "layout");
}
