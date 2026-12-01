import "server-only";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { auth } from "@/auth";
import { asSystem } from "@/db";
import { memberships, tenants, users } from "@/db/schema";

export type Role = "admin" | "manager" | "employee";
export const TENANT_COOKIE = "sn_tenant";

export type Workspace = { tenantId: string; tenantName: string; role: Role };

/** Signed-in user plus the workspace they are acting in. Redirects to /login when signed out. */
export const getContext = cache(async () => {
  // Mark request time first so Auth.js / pg crypto calls never run during prerender (Cache Components).
  await connection();
  const cookieStore = await cookies();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  // One transaction for the workspaces and the account photo: fewer round trips per page.
  const { workspaces, photoUrl } = await asSystem(async (tx) => {
    const workspaces: Workspace[] = await tx
      .select({ tenantId: memberships.tenantId, tenantName: tenants.name, role: memberships.role })
      .from(memberships)
      .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
      .where(eq(memberships.userId, session.user.id));
    const [account] = await tx.select({ photoUrl: users.photoUrl }).from(users).where(eq(users.id, session.user.id));
    return { workspaces, photoUrl: account?.photoUrl ?? null };
  });

  const chosen = cookieStore.get(TENANT_COOKIE)?.value;
  const active = workspaces.find((w) => w.tenantId === chosen) ?? workspaces[0] ?? null;

  return { user: { ...session.user, photoUrl }, workspaces, active };
});

/** Require a workspace role. Admins can do everything managers can. */
export async function requireRole(...roles: Role[]) {
  const ctx = await getContext();
  if (!ctx.active) redirect(ctx.user.isSuperAdmin ? "/platform" : "/signup/plan");
  const allowed = roles.includes(ctx.active.role) || (ctx.active.role === "admin" && roles.includes("manager"));
  if (!allowed) redirect(homeFor(ctx.active.role));
  return { ...ctx, active: ctx.active };
}

export async function requireSuperAdmin() {
  const ctx = await getContext();
  if (!ctx.user.isSuperAdmin) redirect("/");
  return ctx;
}

export function homeFor(role: Role) {
  return role === "employee" ? "/me" : "/dashboard";
}
