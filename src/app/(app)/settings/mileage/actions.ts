"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, tenants } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { mileageSettings, parseSettings } from "@/lib/mileage";

/** Save the reimbursement rate, the photo rule and the long-trip alert. Trips already submitted keep the rate they were submitted at. */
export async function saveMileageSettings(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const parsed = parseSettings({ ratePerKm: String(form.get("ratePerKm") ?? ""), photoRequired: form.get("photoRequired") === "on", longTripKm: String(form.get("longTripKm") ?? "") });
  if ("errors" in parsed) return { error: Object.values(parsed.errors)[0] };
  return withTenant(active.tenantId, async (tx): Promise<ActionFormState> => {
    const before = await mileageSettings(tx, active.tenantId);
    await tx.update(tenants).set({ mileageSettings: parsed.value }).where(eq(tenants.id, active.tenantId));
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.mileage", entity: "tenant", entityId: active.tenantId, meta: { from: before, to: parsed.value } });
    revalidatePath("/settings/mileage");
    revalidatePath("/me/mileage");
    return { ok: "Mileage settings saved." };
  });
}
