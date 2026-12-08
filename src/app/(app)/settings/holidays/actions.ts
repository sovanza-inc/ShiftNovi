"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, publicHolidays, sites } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { holidayError, isState, nationalHolidays } from "@/lib/holidays/rules";
import { ymdIn } from "@/lib/dates";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Add one public holiday for everyone (national) or for one state or territory. */
export async function addHoliday(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const h = { date: str(form, "date"), name: str(form, "name").replace(/\s+/g, " "), region: str(form, "region") };
  const bad = holidayError(h);
  if (bad) return { error: bad };
  return withTenant(active.tenantId, async (tx) => {
    const added = await tx
      .insert(publicHolidays)
      .values({ tenantId: active.tenantId, ...h })
      .onConflictDoNothing()
      .returning({ id: publicHolidays.id });
    if (!added.length) return { error: "That holiday is already listed." };
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.holiday", entity: "tenant", entityId: active.tenantId, meta: { added: h.name, date: h.date, region: h.region } });
    revalidatePath("/settings/holidays");
    return { ok: `${h.name} added.` };
  });
}

export async function removeHoliday(id: string) {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    const [gone] = await tx.delete(publicHolidays).where(eq(publicHolidays.id, id)).returning({ name: publicHolidays.name, date: publicHolidays.date });
    if (gone)
      await tx
        .insert(auditLog)
        .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.holiday", entity: "tenant", entityId: active.tenantId, meta: { removed: gone.name, date: gone.date } });
  });
  revalidatePath("/settings/holidays");
}

/** Fill in the holidays every state observes for a year. Anything already listed is left alone. */
export async function suggestNational(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const year = Number(str(form, "year"));
  const now = Number(ymdIn(new Date()).slice(0, 4));
  if (!Number.isInteger(year) || year < now - 1 || year > now + 3) return { error: "Choose a year from last year to three years ahead." };
  return withTenant(active.tenantId, async (tx) => {
    const added = await tx
      .insert(publicHolidays)
      .values(nationalHolidays(year).map((h) => ({ tenantId: active.tenantId, ...h })))
      .onConflictDoNothing()
      .returning({ id: publicHolidays.id });
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.holiday", entity: "tenant", entityId: active.tenantId, meta: { suggested: year, added: added.length } });
    revalidatePath("/settings/holidays");
    return {
      ok: added.length
        ? `Added ${added.length} national holiday${added.length === 1 ? "" : "s"} for ${year}. Check them against your state's calendar.`
        : `The national holidays for ${year} are already listed.`,
    };
  });
}

/** Which state or territory's holidays a site follows (empty = national holidays only). */
export async function setSiteRegion(siteId: string, form: FormData) {
  const { user, active } = await requireRole("admin");
  const region = str(form, "region");
  if (region && !isState(region)) return;
  await withTenant(active.tenantId, async (tx) => {
    const [row] = await tx
      .update(sites)
      .set({ holidayRegion: region || null })
      .where(eq(sites.id, siteId))
      .returning({ name: sites.name });
    if (row)
      await tx
        .insert(auditLog)
        .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.holiday_region", entity: "site", entityId: siteId, meta: { site: row.name, region: region || null } });
  });
  revalidatePath("/settings/holidays");
}
