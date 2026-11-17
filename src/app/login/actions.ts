"use server";

import { eq } from "drizzle-orm";
import { AuthError } from "next-auth";
import { cookies } from "next/headers";
import { signIn } from "@/auth";
import { asSystem } from "@/db";
import { memberships, users } from "@/db/schema";
import { HOME_COOKIE } from "@/lib/auth/home-cookie";

export type LoginState = { error?: string; email?: string };

/** The page a user lands on: their role's home, or the platform console for super admins. */
async function homeFor(email: string) {
  const [row] = await asSystem((tx) =>
    tx
      .select({ isSuperAdmin: users.isSuperAdmin, role: memberships.role })
      .from(users)
      .leftJoin(memberships, eq(memberships.userId, users.id))
      .where(eq(users.email, email.trim().toLowerCase()))
      .limit(1),
  );
  if (!row) return "/";
  if (row.role) return row.role === "employee" ? "/me" : "/dashboard";
  return row.isSuperAdmin ? "/platform" : "/no-access";
}

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "");
  const next = String(form.get("next") ?? "");
  const home = await homeFor(email);
  // Only meaningful once the session cookie exists too (see proxy.ts); harmless if sign-in fails.
  (await cookies()).set(HOME_COOKIE, home, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  try {
    await signIn("credentials", {
      email,
      password: String(form.get("password") ?? ""),
      // Go straight to the landing page (no "/" hop). Only same-site paths, to avoid open redirects.
      redirectTo: next.startsWith("/") && !next.startsWith("//") && next !== "/" ? next : home,
    });
    return {};
  } catch (e) {
    if (e instanceof AuthError) return { error: "Email or password is incorrect.", email };
    throw e; // signIn's redirect is thrown as an error and must propagate
  }
}
