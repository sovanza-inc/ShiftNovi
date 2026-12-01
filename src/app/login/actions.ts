"use server";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { AuthError } from "next-auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import { asSystem } from "@/db";
import { memberships, type MfaMethod, users } from "@/db/schema";
import { HOME_COOKIE } from "@/lib/auth/home-cookie";
import { CHALLENGE_TTL_MS, chooseMethod, loadChallenge, MFA_COOKIE, requiresMfa, resendCode, resetMethod, startChallenge, verifyCode } from "@/lib/auth/mfa";

export type LoginState = { error?: string; email?: string };
export type VerifyState = { error?: string; ok?: string };

/** The page a user lands on: their role's home, the platform console for super admins, or plan selection for a new sign-up. */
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
  return row.isSuperAdmin ? "/platform" : "/signup/plan";
}

/** Only same-site paths, to avoid open redirects. */
const safeNext = (next: string, home: string) => (next.startsWith("/") && !next.startsWith("//") && next !== "/" ? next : home);

async function setHome(home: string) {
  // Only meaningful once the session cookie exists too (see proxy.ts); harmless if sign-in fails.
  (await cookies()).set(HOME_COOKIE, home, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
}

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(form.get("password") ?? "");
  const home = await homeFor(email);
  const redirectTo = safeNext(String(form.get("next") ?? ""), home);

  // Admins: check the password here, then ask for a second factor instead of signing in.
  const challengeId = await asSystem(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user?.passwordHash || !(await requiresMfa(tx, user.id))) return null;
    if (!(await bcrypt.compare(password, user.passwordHash))) return "bad";
    return startChallenge(tx, user.id);
  });
  if (challengeId === "bad") return { error: "Email or password is incorrect.", email };
  if (challengeId) {
    (await cookies()).set(MFA_COOKIE, `${challengeId}|${redirectTo}`, { httpOnly: true, sameSite: "lax", path: "/login", maxAge: CHALLENGE_TTL_MS / 1000 });
    redirect("/login/verify");
  }

  await setHome(home);
  try {
    await signIn("credentials", { email, password, redirectTo });
    return {};
  } catch (e) {
    if (e instanceof AuthError) return { error: "Email or password is incorrect.", email };
    throw e; // signIn's redirect is thrown as an error and must propagate
  }
}

/** The pending challenge from the cookie, plus where to go once verified. */
export async function pendingChallenge() {
  const raw = (await cookies()).get(MFA_COOKIE)?.value ?? "";
  const [id, next = "/"] = raw.split("|");
  const ch = await loadChallenge(id);
  return ch ? { ch, next } : null;
}

async function requirePending() {
  const p = await pendingChallenge();
  if (!p) redirect("/login?expired=1");
  return p;
}

export async function chooseVerifyMethod(_prev: VerifyState, form: FormData): Promise<VerifyState> {
  const { ch } = await requirePending();
  const method = String(form.get("method") ?? "") as MfaMethod;
  if (!["sms", "email", "totp"].includes(method)) return { error: "Choose how you'd like to receive your code." };
  const error = await chooseMethod(ch, method);
  if (error) return { error };
  redirect("/login/verify");
}

export async function submitVerifyCode(_prev: VerifyState, form: FormData): Promise<VerifyState> {
  const { ch, next } = await requirePending();
  const error = await verifyCode(ch, String(form.get("code") ?? ""));
  if (error) {
    if (error.startsWith("Too many")) {
      (await cookies()).delete({ name: MFA_COOKIE, path: "/login" });
      redirect("/login?locked=1");
    }
    return { error };
  }
  const home = await homeFor(ch.user.email);
  await setHome(home);
  (await cookies()).delete({ name: MFA_COOKIE, path: "/login" });
  await signIn("credentials", { email: ch.user.email, challenge: ch.challenge.id, redirectTo: next === "/" ? home : next });
  return {};
}

export async function resendVerifyCode(): Promise<VerifyState> {
  const { ch } = await requirePending();
  const error = await resendCode(ch);
  return error ? { error } : { ok: "A new code is on its way." };
}

export async function changeVerifyMethod() {
  const { ch } = await requirePending();
  await resetMethod(ch);
  redirect("/login/verify");
}
