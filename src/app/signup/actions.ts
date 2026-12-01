"use server";

import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { AuthError } from "next-auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signIn } from "@/auth";
import { asSystem } from "@/db";
import { auditLog, users } from "@/db/schema";
import { canSimulatePayment, type Order, placeOrder, recordPayment, subscriptionOf } from "@/lib/billing";
import { HOME_COOKIE } from "@/lib/auth/home-cookie";
import { getContext, TENANT_COOKIE } from "@/lib/auth/session";
import { REFERRAL_SOURCES } from "./options";

export type SignupState = { error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string> };

const accountSchema = z.object({
  firstName: z.string().trim().min(1, "Enter your first name.").max(60),
  lastName: z.string().trim().min(1, "Enter your last name.").max(60),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(10, "Use at least 10 characters.").max(200),
  referral: z.enum(Object.keys(REFERRAL_SOURCES) as [string, ...string[]]).or(z.literal("")),
});

/** W1: create the account, sign in, then choose a plan. The workspace is created at checkout. */
export async function createAccount(_prev: SignupState, form: FormData): Promise<SignupState> {
  const raw = Object.fromEntries(form) as Record<string, string>;
  const values = { firstName: raw.firstName ?? "", lastName: raw.lastName ?? "", email: raw.email ?? "", referral: raw.referral ?? "" };
  const parsed = accountSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Check the highlighted fields.", fieldErrors, values };
  }
  const v = parsed.data;
  const created = await asSystem(async (tx) => {
    const [exists] = await tx.select({ id: users.id }).from(users).where(eq(users.email, v.email));
    if (exists) return null;
    const [u] = await tx
      .insert(users)
      .values({ email: v.email, name: `${v.firstName} ${v.lastName}`, passwordHash: await bcrypt.hash(v.password, 10), referralSource: v.referral || null })
      .returning({ id: users.id });
    await tx.insert(auditLog).values({ actorUserId: u.id, action: "auth.sign_up", entity: "user", entityId: u.id, meta: { referral: v.referral || null } });
    return u;
  });
  if (!created) return { error: "An account with this email already exists. Sign in instead.", fieldErrors: { email: "Already registered." }, values };

  (await cookies()).set(HOME_COOKIE, "/dashboard", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  try {
    await signIn("credentials", { email: v.email, password: v.password, redirectTo: "/signup/plan" });
  } catch (e) {
    if (e instanceof AuthError) return { error: "Your account was created, but signing in failed. Try signing in.", values };
    throw e;
  }
  return {};
}

/**
 * The signed-in user's place in the sign-up flow: no workspace yet, or an admin whose workspace awaits payment.
 * Anyone further along goes to their workspace.
 */
export async function signupContext() {
  const ctx = await getContext();
  if (!ctx.active) return { ctx, pending: null };
  if (ctx.active.role !== "admin") redirect("/");
  const sub = await asSystem((tx) => subscriptionOf(tx, ctx.active!.tenantId));
  return { ctx, pending: sub, tenantId: ctx.active.tenantId };
}

export type CheckoutState = { error?: string };

/** W2A1–A3 "Continue" / "Start free trial". */
export async function placeOrderAction(_prev: CheckoutState, form: FormData): Promise<CheckoutState> {
  const { ctx, pending, tenantId } = await signupContext();
  if (pending && pending.status !== "pending_payment") redirect("/billing");
  const plan = String(form.get("plan"));
  if (!["nfc", "mobile", "zkteco"].includes(plan)) return { error: "Choose a plan." };
  const order: Order = {
    plan: plan as Order["plan"],
    cycle: form.get("cycle") === "annual" ? "annual" : "monthly",
    people: Number(form.get("people")),
    payroll: form.get("payroll") === "on",
    nfcCards: Number(form.get("nfcCards") ?? 0),
    device: String(form.get("device") ?? "") as Order["device"],
    devices: Number(form.get("devices") ?? 1),
  };
  const firstName = ctx.user.name.split(" ")[0] || "My";
  const { tenantId: id, trial } = await asSystem((tx) => placeOrder(tx, ctx.user.id, firstName, order, pending ? tenantId : undefined));
  (await cookies()).set(TENANT_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  redirect(trial ? "/signup/done" : "/signup/payment");
}

/** Development stand-in for Stripe Checkout succeeding. */
export async function simulatePayment() {
  if (!canSimulatePayment()) redirect("/signup/payment");
  const { ctx, pending, tenantId } = await signupContext();
  if (!pending || !tenantId) redirect("/signup/plan");
  await asSystem((tx) => recordPayment(tx, tenantId, ctx.user.id));
  redirect("/signup/done");
}
