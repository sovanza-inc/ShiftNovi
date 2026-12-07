"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db";
import { auditLog, tenants } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { locationSettings } from "@/lib/settings";

export type FormState = { error?: string; ok?: string };

/** S2: browser clock-in controls and how long locations are kept. */
export async function saveLocationControls(_prev: FormState, form: FormData): Promise<FormState> {
  const { user, active } = await requireRole("admin");
  const parsed = z
    .object({ enabled: z.enum(["on", "off"]), restrictToRadius: z.enum(["on", "off"]), retentionDays: z.coerce.number().refine((n) => [90, 365, 730, 2555].includes(n)) })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Check the values and try again." };
  const v = parsed.data;
  await withTenant(active.tenantId, async (tx) => {
    const [t] = await tx.select({ s: tenants.locationSettings }).from(tenants).where(eq(tenants.id, active.tenantId));
    const next = {
      ...t.s,
      enabled: v.enabled === "on",
      restrictToRadius: v.restrictToRadius === "on",
      outsidePolicy: v.restrictToRadius === "on" ? ("prevent" as const) : ("flag" as const),
      retentionDays: v.retentionDays,
    };
    await tx.update(tenants).set({ locationSettings: next }).where(eq(tenants.id, active.tenantId));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.location", entity: "tenant", entityId: active.tenantId, meta: next });
  });
  revalidatePath("/privacy", "layout");
  revalidatePath("/me", "layout");
  return { ok: "Location settings saved." };
}

/** Publishing a changed notice bumps its version, so every employee is asked to accept it again before clocking in online. */
export async function publishNotice(_prev: FormState, form: FormData): Promise<FormState> {
  const { user, active } = await requireRole("admin");
  const text = String(form.get("noticeText") ?? "").trim();
  if (text.length < 40) return { error: "The notice should explain what is collected, when, and why (at least a sentence or two)." };
  if (text.length > 2000) return { error: "Keep the notice under 2,000 characters." };
  let version = 0;
  await withTenant(active.tenantId, async (tx) => {
    const [t] = await tx.select({ s: tenants.locationSettings }).from(tenants).where(eq(tenants.id, active.tenantId));
    const current = locationSettings(t.s);
    version = current.noticeVersion + 1;
    await tx
      .update(tenants)
      .set({ locationSettings: { ...t.s, noticeText: text, noticeVersion: version } })
      .where(eq(tenants.id, active.tenantId));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "notice.location_publish", entity: "tenant", entityId: active.tenantId, meta: { version } });
  });
  revalidatePath("/privacy", "layout");
  revalidatePath("/me", "layout");
  return { ok: `Version ${version} published. Staff will be asked to accept it the next time they clock in online.` };
}
