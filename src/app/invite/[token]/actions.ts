"use server";

import bcrypt from "bcryptjs";
import { and, eq, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signIn } from "@/auth";
import { asSystem } from "@/db";
import { auditLog, employees, invites, memberships, users } from "@/db/schema";
import { findInvite } from "@/lib/auth/invites";
import { HOME_COOKIE } from "@/lib/auth/home-cookie";
import { requiresMfa } from "@/lib/auth/mfa";

export type AcceptState = { error?: string };

/** A5: accept an invite. New people choose a password; people who already have a ShiftNovi login confirm theirs. */
export async function acceptInvite(token: string, _prev: AcceptState, form: FormData): Promise<AcceptState> {
  const found = await findInvite(token);
  if (!found) return { error: "This invite has expired or was already used. Ask your admin for a new one." };
  const { invite } = found;
  const parsed = z
    .object({ name: z.string().trim().min(2, "Enter your name.").max(100), password: z.string().min(10, "Use at least 10 characters for your password.").max(200), confirm: z.string().optional() })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  if (!found.hasAccount && v.password !== v.confirm) return { error: "The passwords don't match." };

  const error = await asSystem(async (tx) => {
    let [user] = await tx.select().from(users).where(eq(users.email, invite.email));
    if (user) {
      if (!user.passwordHash || !(await bcrypt.compare(v.password, user.passwordHash))) return "That password doesn't match your existing ShiftNovi login.";
    } else {
      [user] = await tx
        .insert(users)
        .values({ email: invite.email, name: v.name, passwordHash: await bcrypt.hash(v.password, 10) })
        .returning();
    }
    await tx.insert(memberships).values({ tenantId: invite.tenantId, userId: user.id, role: invite.role }).onConflictDoNothing();
    // Link the login to the matching employee record so they see their own roster and timesheets.
    const [emp] = invite.employeeId
      ? await tx.select().from(employees).where(eq(employees.id, invite.employeeId))
      : await tx
          .select()
          .from(employees)
          .where(and(eq(employees.tenantId, invite.tenantId), eq(employees.email, invite.email), isNull(employees.userId)));
    if (emp && !emp.userId) await tx.update(employees).set({ userId: user.id }).where(eq(employees.id, emp.id));
    // Clock-In & Access history on the person's profile.
    if (emp) await tx.insert(auditLog).values({ tenantId: invite.tenantId, actorUserId: user.id, action: "access.activated", entity: "person", entityId: emp.id, meta: { method: invite.method } });
    await tx.update(invites).set({ acceptedAt: new Date() }).where(eq(invites.id, invite.id));
    await tx
      .insert(auditLog)
      .values({ tenantId: invite.tenantId, actorUserId: user.id, action: "user.invite_accept", entity: "user", entityId: user.id, meta: { role: invite.role, linkedEmployee: !!emp } });
    return null;
  });
  if (error) return { error };

  const home = invite.role === "employee" ? "/me" : "/dashboard";
  // Admins confirm every sign-in with a second factor, so they continue from the sign-in page.
  if (await asSystem(async (tx) => requiresMfa(tx, (await tx.select({ id: users.id }).from(users).where(eq(users.email, invite.email)))[0].id))) {
    redirect("/login?joined=1");
  }
  (await cookies()).set(HOME_COOKIE, home, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  await signIn("credentials", { email: invite.email, password: v.password, redirectTo: home });
  return {};
}
