"use server";

import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import type { ActionFormState } from "@/components/ui";
import { asSystem, type Tx, withTenant } from "@/db";
import { auditLog, employees, invites, memberships, users } from "@/db/schema";
import { sha256 } from "@/lib/auth/invites";
import { requireRole } from "@/lib/auth/session";
import { queueMessage } from "@/lib/messaging";
import { availableMobileModules, type ClockPolicy, MOBILE_MODULES, normalisePolicy, orgMobile, POLICY_SETTINGS } from "@/lib/mobile";

const tab = (id: string) => `/people/${id}/access`;
const INVITE_DAYS = 7;

async function audit(tx: Tx, tenantId: string, userId: string, personId: string, action: string, meta: Record<string, unknown> = {}) {
  await tx.insert(auditLog).values({ tenantId, actorUserId: userId, action: `access.${action}`, entity: "person", entityId: personId, meta });
}

/** §3.1: turning access off revokes pending invitations and blocks app/browser clock-in; records are kept. */
export async function setMobileAccess(personId: string, on: boolean) {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    await tx.update(employees).set({ mobileAccess: on }).where(eq(employees.id, personId));
    if (!on)
      await tx
        .update(invites)
        .set({ revokedAt: new Date() })
        .where(and(eq(invites.employeeId, personId), isNull(invites.acceptedAt), isNull(invites.revokedAt)));
    await audit(tx, active.tenantId, user.id, personId, on ? "enabled" : "disabled");
  });
  revalidatePath(tab(personId));
}

/**
 * §3.2–3.3: invite by email or SMS using the contact details from the Personal tab. A new invitation replaces
 * any unused one. The link is time-limited and ties the account to this workspace and person automatically.
 */
export async function sendMobileInvite(personId: string, _prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const method = form.get("method") === "sms" ? "sms" : "email";
  const token = randomBytes(24).toString("base64url");
  const h = await headers();
  const link = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/invite/${token}`;

  type Message = { channel: "email" | "sms"; to: string; subject?: string; body: string };
  let message = null as Message | null;
  const result = await withTenant(active.tenantId, async (tx): Promise<ActionFormState> => {
    const [p] = await tx.select().from(employees).where(eq(employees.id, personId));
    if (!p) return { error: "That person no longer exists." };
    if (!p.mobileAccess) return { error: "Turn on mobile app access first." };
    if (p.userId) return { error: "They already have an active login." };
    // Sign-in is by email, so an email is needed either way; SMS only delivers the link.
    if (!p.email) return { error: "Add an email address on the Personal tab first. It's what they sign in with." };
    if (method === "sms" && !p.phone?.startsWith("+")) return { error: "Add a mobile number (with country code) on the Personal tab first." };
    const sentTo = method === "email" ? p.email : p.phone!;
    const email = p.email;
    const [taken] = await tx.select({ id: memberships.id }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(eq(users.email, email));
    if (taken) return { error: "That email already has access to this workspace." };

    const pending = await tx
      .update(invites)
      .set({ revokedAt: new Date() })
      .where(and(eq(invites.employeeId, personId), isNull(invites.acceptedAt), isNull(invites.revokedAt)))
      .returning({ id: invites.id });
    await tx.insert(invites).values({
      tenantId: active.tenantId,
      email,
      name: `${p.firstName} ${p.lastName}`,
      role: "employee",
      employeeId: personId,
      tokenHash: sha256(token),
      invitedBy: user.id,
      expiresAt: new Date(Date.now() + INVITE_DAYS * 86400_000),
      method,
      sentTo,
    });
    await audit(tx, active.tenantId, user.id, personId, pending.length ? "invite_resent" : "invite_sent", { method, to: method === "sms" ? `•••• ${sentTo.slice(-3)}` : sentTo });
    message = {
      channel: method,
      to: sentTo,
      subject: method === "email" ? `${active.tenantName} invited you to ShiftNovi` : undefined,
      body: `Hi ${p.firstName}, ${active.tenantName} has invited you to ShiftNovi. Open this link within ${INVITE_DAYS} days to set your password: ${link} Then download the ShiftNovi app from the App Store or Google Play and sign in.`,
    };
    return { ok: `Invitation ${pending.length ? "resent" : "sent"} by ${method === "sms" ? "SMS" : "email"}. It expires in ${INVITE_DAYS} days.`, link };
  });
  // The outbox is system-only (row-level security), so the message is queued outside the tenant transaction.
  // (Assigned inside the transaction callback, which TypeScript's narrowing can't see.)
  const m = message as Message | null;
  if (m) {
    await asSystem((tx) => queueMessage(tx, { ...m, purpose: "mobile_invite", tenantId: active.tenantId }));
  }
  revalidatePath(tab(personId));
  return result;
}

export async function revokeMobileInvite(personId: string) {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    const done = await tx
      .update(invites)
      .set({ revokedAt: new Date() })
      .where(and(eq(invites.employeeId, personId), isNull(invites.acceptedAt), isNull(invites.revokedAt)))
      .returning({ id: invites.id });
    if (done.length) await audit(tx, active.tenantId, user.id, personId, "invite_revoked");
  });
  revalidatePath(tab(personId));
}

/** §4–6: use the organisation's clock-in settings, or custom ones for this person (geofence needs GPS). */
export async function saveClockPolicy(personId: string, _prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const custom = form.get("mode") === "custom";
  const read = (dir: "in" | "out") => Object.fromEntries(POLICY_SETTINGS.map((s) => [s.key, form.get(`${dir}.${s.key}`) === "on"])) as ClockPolicy["in"];
  const policy: ClockPolicy | null = custom ? normalisePolicy({ in: read("in"), out: read("out"), breaks: form.get("breaks") === "on" }) : null;
  await withTenant(active.tenantId, async (tx) => {
    const [p] = await tx.select({ before: employees.clockPolicy }).from(employees).where(eq(employees.id, personId));
    await tx.update(employees).set({ clockPolicy: policy }).where(eq(employees.id, personId));
    await audit(tx, active.tenantId, user.id, personId, "policy", { from: p?.before ?? "organisation", to: policy ?? "organisation" });
  });
  revalidatePath(tab(personId));
  return { ok: custom ? "Custom clock-in settings saved." : "Using the organisation's settings." };
}

/** §7: which mobile modules this person can use (only modules in the plan and suited to their person type). */
export async function saveMobileModules(personId: string, _prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  return withTenant(active.tenantId, async (tx) => {
    const [p] = await tx.select({ type: employees.personType, before: employees.mobileModules }).from(employees).where(eq(employees.id, personId));
    if (!p) return { error: "That person no longer exists." };
    const { plan } = await orgMobile(tx, active.tenantId);
    const allowed = availableMobileModules(plan, p.type);
    const chosen = form
      .getAll("modules")
      .map(String)
      .filter((m) => (allowed as string[]).includes(m));
    await tx.update(employees).set({ mobileModules: chosen }).where(eq(employees.id, personId));
    await audit(tx, active.tenantId, user.id, personId, "modules", {
      to: chosen.map((m) => MOBILE_MODULES[m as keyof typeof MOBILE_MODULES].label),
    });
    revalidatePath(tab(personId));
    return { ok: "Module permissions saved." };
  });
}

/** Go back to the organisation's default modules (set in Mobile Apps). */
export async function resetMobileModules(personId: string) {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    await tx.update(employees).set({ mobileModules: null }).where(eq(employees.id, personId));
    await audit(tx, active.tenantId, user.id, personId, "modules", { to: "organisation defaults" });
  });
  revalidatePath(tab(personId));
}
