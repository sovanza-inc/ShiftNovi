"use server";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { asSystem, withTenant } from "@/db";
import { auditLog, employees, users } from "@/db/schema";
import { myEmployee } from "@/lib/people/employee";
import { requireRole } from "@/lib/auth/session";

export type FormState = { error?: string; ok?: string };

/** EW10: the contact details an employee keeps up to date themselves. Name and employee ID stay with the admin. */
export async function saveProfile(_prev: FormState, form: FormData): Promise<FormState> {
  const { user, active } = await requireRole("employee");
  const parsed = z
    .object({
      phone: z
        .string()
        .trim()
        .max(30)
        .refine((s) => s === "" || /^[+\d][\d\s()-]{7,}$/.test(s), "Enter a phone number like 0412 345 678."),
      email: z.string().trim().toLowerCase().email("Enter a valid email address.").or(z.literal("")),
      address: z.string().trim().max(200),
      emergencyContact: z.string().trim().max(200),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  return withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return { error: "Your login isn't linked to an employee record yet." };
    await tx
      .update(employees)
      .set({ phone: v.phone || null, email: v.email || null, address: v.address || null, emergencyContact: v.emergencyContact || null })
      .where(eq(employees.id, me.e.id));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "profile.update", entity: "employee", entityId: me.e.id });
    revalidatePath("/me/profile");
    return { ok: "Profile saved." };
  });
}

/** Change your own password. The current one is checked first. */
export async function changePassword(_prev: FormState, form: FormData): Promise<FormState> {
  const { user, active } = await requireRole("employee");
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  if (next.length < 10) return { error: "Use at least 10 characters for your new password." };
  if (next !== String(form.get("confirm") ?? "")) return { error: "The new passwords don't match." };
  if (next === current) return { error: "Choose a password you haven't used here." };
  return asSystem(async (tx) => {
    const [u] = await tx.select().from(users).where(eq(users.id, user.id));
    if (!u?.passwordHash || !(await bcrypt.compare(current, u.passwordHash))) return { error: "Your current password is incorrect." };
    await tx
      .update(users)
      .set({ passwordHash: await bcrypt.hash(next, 10) })
      .where(eq(users.id, user.id));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "auth.password_change", entity: "user", entityId: user.id });
    return { ok: "Password changed. Use it next time you sign in." };
  });
}
