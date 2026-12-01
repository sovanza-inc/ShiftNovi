"use server";

import { randomBytes } from "node:crypto";
import { and, count, eq, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isValidAbn } from "@/lib/abn";
import { withTenant } from "@/db";
import { auditLog, employees, invites, leaveTypes, memberships, payPeriodLocks, tenants, users } from "@/db/schema";
import { sha256 } from "@/lib/auth/invites";
import { requireRole } from "@/lib/auth/session";
import { DEFAULT_TIMESHEET_RULES } from "@/lib/settings";

export type FormState = { error?: string; ok?: string; link?: string };

/** S9: organisation details. Pay-period changes are refused once any period has been locked. */
export async function saveOrganisation(_prev: FormState, form: FormData): Promise<FormState> {
  const { user, active } = await requireRole("admin");
  const parsed = z
    .object({
      name: z.string().trim().min(2, "Enter the organisation name.").max(120),
      abn: z
        .string()
        .trim()
        .transform((s) => s.replace(/\s/g, ""))
        .refine((s) => s === "" || /^\d{11}$/.test(s), "An ABN has 11 digits.")
        .refine((s) => s === "" || isValidAbn(s), "That ABN isn't valid. Check the number."),
      payPeriodDays: z.coerce.number().refine((n) => n === 7 || n === 14, "Choose weekly or fortnightly."),
      payPeriodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the first day of a pay period."),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  return withTenant(active.tenantId, async (tx) => {
    const [t] = await tx.select().from(tenants).where(eq(tenants.id, active.tenantId));
    const periodChanged = t.payPeriodDays !== v.payPeriodDays || t.payPeriodStart !== v.payPeriodStart;
    if (periodChanged) {
      const [{ n }] = await tx.select({ n: count() }).from(payPeriodLocks);
      if (n > 0) return { error: "Pay periods can't change after a period has been locked. Contact support to change your pay cycle." };
      if (new Date(`${v.payPeriodStart}T12:00:00Z`).getUTCDay() !== 1) return { error: "Pay periods start on a Monday." };
    }
    await tx
      .update(tenants)
      .set({ name: v.name, abn: v.abn || null, payPeriodDays: v.payPeriodDays, payPeriodStart: v.payPeriodStart })
      .where(eq(tenants.id, active.tenantId));
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.organisation", entity: "tenant", entityId: active.tenantId, meta: { name: v.name, periodChanged } });
    revalidatePath("/", "layout");
    return { ok: "Organisation details saved." };
  });
}

/** S7: the rules the timesheet engine applies. They affect unapproved timesheets straight away. */
export async function saveRules(_prev: FormState, form: FormData): Promise<FormState> {
  const { user, active } = await requireRole("admin");
  const parsed = z
    .object({
      roundingMin: z.coerce.number().refine((n) => [0, 1, 5, 6, 10, 15].includes(n)),
      earlyStartMin: z.coerce.number().int().min(0).max(120),
      autoBreakAfterH: z.coerce.number().min(0).max(12),
      dailyOrdinaryH: z.coerce.number().min(1).max(12),
      minOvertimeMin: z.coerce.number().int().min(0).max(60),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Check the values and try again." };
  await withTenant(active.tenantId, async (tx) => {
    await tx.update(tenants).set({ timesheetRules: parsed.data }).where(eq(tenants.id, active.tenantId));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.timesheet_rules", entity: "tenant", entityId: active.tenantId, meta: parsed.data });
  });
  revalidatePath("/", "layout");
  return { ok: "Rules saved. Unapproved timesheets now use them; approved and locked hours don't change." };
}

export async function resetRules() {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    await tx.update(tenants).set({ timesheetRules: {} }).where(eq(tenants.id, active.tenantId));
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.timesheet_rules", entity: "tenant", entityId: active.tenantId, meta: { ...DEFAULT_TIMESHEET_RULES, reset: true } });
  });
  revalidatePath("/", "layout");
  redirect("/settings/rules");
}

/** S8: invite someone. Email delivery isn't connected yet, so the admin copies the one-time link from the result. */
export async function inviteUser(_prev: FormState, form: FormData): Promise<FormState> {
  const { user, active } = await requireRole("admin");
  const parsed = z
    .object({
      name: z.string().trim().min(2, "Enter their name.").max(100),
      email: z.string().trim().toLowerCase().email("Enter a valid email address."),
      role: z.enum(["admin", "manager", "employee"]),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const token = randomBytes(24).toString("base64url");
  const result = await withTenant(active.tenantId, async (tx) => {
    // Emails are citext, so this match ignores case.
    const [{ n: already }] = await tx.select({ n: count() }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(eq(users.email, v.email));
    if (already) return { error: "That person already has access to this workspace." };
    const [emp] = await tx
      .select({ id: employees.id })
      .from(employees)
      .where(and(eq(employees.email, v.email), isNull(employees.userId)));
    await tx
      .update(invites)
      .set({ revokedAt: new Date() })
      .where(and(eq(invites.email, v.email), isNull(invites.acceptedAt), isNull(invites.revokedAt)));
    await tx.insert(invites).values({
      tenantId: active.tenantId,
      email: v.email,
      name: v.name,
      role: v.role,
      employeeId: emp?.id ?? null,
      tokenHash: sha256(token),
      invitedBy: user.id,
      expiresAt: new Date(Date.now() + 7 * 86400_000),
    });
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "user.invite", entity: "invite", entityId: v.email, meta: { role: v.role, linkedEmployee: !!emp } });
    return null;
  });
  if (result) return result;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  revalidatePath("/settings/users");
  return { ok: `Invite created for ${v.email}. It expires in 7 days.`, link: `${origin}/invite/${token}` };
}

export async function revokeInvite(id: string) {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    await tx
      .update(invites)
      .set({ revokedAt: new Date() })
      .where(and(eq(invites.id, id), isNull(invites.acceptedAt)));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "user.invite_revoke", entity: "invite", entityId: id });
  });
  revalidatePath("/settings/users");
  redirect("/settings/users");
}

/** Change someone's role, or remove their access. The last admin can't be demoted or removed. */
export async function updateMember(membershipId: string, form: FormData) {
  const { user, active } = await requireRole("admin");
  const intent = form.get("intent");
  const role = z.enum(["admin", "manager", "employee"]).safeParse(form.get("role"));
  let error = "";
  await withTenant(active.tenantId, async (tx) => {
    const [m] = await tx.select().from(memberships).where(eq(memberships.id, membershipId));
    if (!m) return;
    if (m.userId === user.id) {
      error = "self";
      return;
    }
    if (m.role === "admin" && (intent === "remove" || (role.success && role.data !== "admin"))) {
      const [{ n }] = await tx
        .select({ n: count() })
        .from(memberships)
        .where(and(eq(memberships.role, "admin"), ne(memberships.id, m.id)));
      if (n === 0) {
        error = "last-admin";
        return;
      }
    }
    if (intent === "remove") {
      await tx.delete(memberships).where(eq(memberships.id, m.id));
      await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "user.remove", entity: "user", entityId: m.userId, meta: { role: m.role } });
    } else if (role.success && role.data !== m.role) {
      await tx.update(memberships).set({ role: role.data }).where(eq(memberships.id, m.id));
      await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "user.role", entity: "user", entityId: m.userId, meta: { from: m.role, to: role.data } });
    }
  });
  revalidatePath("/settings/users");
  redirect(`/settings/users${error ? `?error=${error}` : "?saved=1"}`);
}

/** L5: add or edit a leave type. */
export async function saveLeaveType(_prev: FormState, form: FormData): Promise<FormState> {
  const { user, active } = await requireRole("admin");
  const parsed = z
    .object({
      id: z.string().uuid().optional().or(z.literal("")),
      name: z.string().trim().min(2, "Enter a name.").max(60),
      payrollCode: z.string().trim().max(60).optional(),
      paid: z.literal("on").optional(),
      tracksBalance: z.literal("on").optional(),
      active: z.literal("on").optional(),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const values = { name: v.name, payrollCode: v.payrollCode || null, paid: !!v.paid, tracksBalance: !!v.tracksBalance, active: !!v.active };
  await withTenant(active.tenantId, async (tx) => {
    if (v.id) await tx.update(leaveTypes).set(values).where(eq(leaveTypes.id, v.id));
    else await tx.insert(leaveTypes).values({ tenantId: active.tenantId, ...values, sortOrder: 99 });
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: v.id ? "leave_type.update" : "leave_type.create", entity: "leave_type", entityId: v.id || null, meta: values });
  });
  revalidatePath("/settings/leave-types");
  revalidatePath("/me/leave", "layout");
  redirect("/settings/leave-types?saved=1");
}
