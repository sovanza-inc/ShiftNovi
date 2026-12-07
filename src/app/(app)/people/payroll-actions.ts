"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, employees } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { cleanMappings, companyMappings, PAY_CATEGORIES } from "@/lib/payroll";

const tab = (id: string) => `/people/${id}/payroll`;

/** §3: leave someone out of payroll exports (e.g. a contractor paid elsewhere). Their hours and records stay. */
export async function setPayrollExcluded(personId: string, excluded: boolean) {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    await tx.update(employees).set({ payrollExcluded: excluded }).where(eq(employees.id, personId));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: excluded ? "payroll.excluded" : "payroll.included", entity: "person", entityId: personId });
  });
  revalidatePath(tab(personId));
}

/** §4 Edit Mapping: per-person overrides of the company mappings. Blank keeps the company default. Audited. */
export async function savePersonMappings(personId: string, _prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const result = await withTenant(active.tenantId, async (tx) => {
    const { leave } = await companyMappings(tx, active.tenantId);
    const keys = [...PAY_CATEGORIES.map((c) => c.key as string), ...leave.map((l) => `leave:${l.id}`)];
    const entries = [...form.entries()].filter(([k]) => k.startsWith("map.")).map(([k, v]) => [k.slice(4), String(v)] as [string, string]);
    const next = cleanMappings(entries, keys);
    const [p] = await tx.select({ before: employees.payrollMappings }).from(employees).where(eq(employees.id, personId));
    if (!p) return { error: "That person no longer exists." };
    await tx
      .update(employees)
      .set({ payrollMappings: Object.keys(next).length ? next : null })
      .where(eq(employees.id, personId));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "payroll.mapping", entity: "person", entityId: personId, meta: { from: p.before ?? {}, to: next } });
    return null;
  });
  if (result) return result;
  revalidatePath(tab(personId));
  redirect(`${tab(personId)}?mapped=1`);
}
