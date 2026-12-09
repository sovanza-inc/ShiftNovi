"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, productionActivities } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { listActivities, parseActivity } from "@/lib/production";

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Add a production activity: what is counted and an optional rate per unit. */
export async function addActivity(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const parsed = parseActivity({ name: str(form, "name"), unit: str(form, "unit"), rate: str(form, "rate") });
  if ("errors" in parsed) return { error: Object.values(parsed.errors)[0] };
  const v = parsed.value;
  return withTenant(active.tenantId, async (tx): Promise<ActionFormState> => {
    const existing = await listActivities(tx);
    if (existing.some((a) => a.name.toLowerCase() === v.name.toLowerCase())) return { error: "An activity with that name already exists." };
    await tx.insert(productionActivities).values({ tenantId: active.tenantId, name: v.name, unit: v.unit, rateCents: v.rateCents === null ? null : String(v.rateCents) });
    await tx
      .insert(auditLog)
      .values({
        tenantId: active.tenantId,
        actorUserId: user.id,
        action: "settings.production_activity",
        entity: "tenant",
        entityId: active.tenantId,
        meta: { added: v.name, unit: v.unit, rateCents: v.rateCents },
      });
    revalidatePath("/settings/production");
    revalidatePath("/me/production");
    return { ok: `${v.name} added.` };
  });
}

/** Change an activity's rate. Records already submitted keep the rate they were submitted at. */
export async function setActivityRate(id: string, form: FormData) {
  const { user, active } = await requireRole("admin");
  const parsed = parseActivity({ name: "ok", unit: "u", rate: str(form, "rate") });
  if ("errors" in parsed) return;
  await withTenant(active.tenantId, async (tx) => {
    const [a] = await tx
      .update(productionActivities)
      .set({ rateCents: parsed.value.rateCents === null ? null : String(parsed.value.rateCents) })
      .where(eq(productionActivities.id, id))
      .returning({ name: productionActivities.name });
    if (a)
      await tx
        .insert(auditLog)
        .values({
          tenantId: active.tenantId,
          actorUserId: user.id,
          action: "settings.production_activity",
          entity: "tenant",
          entityId: active.tenantId,
          meta: { rate: a.name, rateCents: parsed.value.rateCents },
        });
  });
  revalidatePath("/settings/production");
}

/** Hide an activity from new records, or bring it back. Existing records are kept. */
export async function setActivityActive(id: string, on: boolean) {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    const [a] = await tx.update(productionActivities).set({ active: on }).where(eq(productionActivities.id, id)).returning({ name: productionActivities.name });
    if (a)
      await tx
        .insert(auditLog)
        .values({
          tenantId: active.tenantId,
          actorUserId: user.id,
          action: "settings.production_activity",
          entity: "tenant",
          entityId: active.tenantId,
          meta: { [on ? "restored" : "hidden"]: a.name },
        });
  });
  revalidatePath("/settings/production");
  revalidatePath("/me/production");
}
