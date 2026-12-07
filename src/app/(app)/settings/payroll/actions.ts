"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, tenants } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { cleanMappings, PAY_CATEGORIES } from "@/lib/payroll";

/** Company-wide default payroll mappings (§4). Leave types keep their own payroll codes (Settings → Leave types). */
export async function saveCompanyMappings(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const entries = [...form.entries()].filter(([k]) => k.startsWith("map.")).map(([k, v]) => [k.slice(4), String(v)] as [string, string]);
  const next = cleanMappings(
    entries,
    PAY_CATEGORIES.map((c) => c.key),
  );
  await withTenant(active.tenantId, async (tx) => {
    const [t] = await tx.select({ before: tenants.payrollMappings }).from(tenants).where(eq(tenants.id, active.tenantId));
    await tx.update(tenants).set({ payrollMappings: next }).where(eq(tenants.id, active.tenantId));
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.payroll_mapping", entity: "tenant", entityId: active.tenantId, meta: { from: t?.before ?? {}, to: next } });
  });
  revalidatePath("/settings/payroll");
  return { ok: "Payroll mappings saved." };
}
