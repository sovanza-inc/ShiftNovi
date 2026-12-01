"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withTenant } from "@/db";
import { tenants, users } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { customisable, planOf } from "@/lib/nav";

/** Customise Sidebar: hide or restore shortcuts. Never activates or deactivates a module, and never deletes data. */
export async function saveSidebar(form: FormData) {
  const { user, active } = await requireRole("manager");
  await withTenant(active.tenantId, async (tx) => {
    const [t] = await tx.select({ planCode: tenants.planCode }).from(tenants).where(eq(tenants.id, active.tenantId));
    const keys = customisable(active.role, planOf(t?.planCode)).map((m) => m.key);
    const shown = new Set(form.getAll("show").map(String));
    await tx
      .update(users)
      .set({ hiddenNav: keys.filter((k) => !shown.has(k)) })
      .where(eq(users.id, user.id));
  });
  revalidatePath("/", "layout");
  redirect("/settings/sidebar?saved=1");
}
