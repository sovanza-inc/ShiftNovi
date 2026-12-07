import "server-only";
import { and, desc, eq, inArray, like, or, type SQL } from "drizzle-orm";
import { asSystem, type Tx } from "@/db";
import { auditLog, employees, invites, outbox, tenants, users } from "@/db/schema";
import { ymdIn } from "@/lib/dates";
import { planOf } from "@/lib/nav";
import { locationSettings } from "@/lib/settings";
import { appStatus, availableMobileModules, effectiveModules, effectivePolicy, mobileDefaults, outsidePolicy } from "./rules";

export * from "./rules";

/** Organisation mobile settings: defaults from the Mobile Apps module plus the outside-geofence rule. */
export async function orgMobile(tx: Tx, tenantId: string) {
  const [t] = await tx.select({ planCode: tenants.planCode, mobileDefaults: tenants.mobileDefaults, location: tenants.locationSettings }).from(tenants).where(eq(tenants.id, tenantId));
  const location = locationSettings(t.location);
  return { plan: planOf(t.planCode), defaults: mobileDefaults(t.mobileDefaults), location, outside: outsidePolicy(location) };
}

/** Everything the Clock-In & Access tab shows for one person (§3–9). */
export async function loadAccess(tx: Tx, tenantId: string, person: typeof employees.$inferSelect) {
  const org = await orgMobile(tx, tenantId);
  const today = ymdIn(new Date());
  const [invite] = await tx.select().from(invites).where(eq(invites.employeeId, person.id)).orderBy(desc(invites.createdAt)).limit(1);
  // The outbox is system-only (row-level security), so delivery status is read on the system connection.
  const [delivery] = invite?.sentTo
    ? await asSystem((sys) =>
        sys
          .select({ status: outbox.status })
          .from(outbox)
          .where(and(eq(outbox.tenantId, tenantId), eq(outbox.to, invite.sentTo!), eq(outbox.purpose, "mobile_invite")))
          .orderBy(desc(outbox.createdAt))
          .limit(1),
      )
    : [];
  const [login] = person.userId ? await tx.select({ email: users.email, lastLoginAt: users.lastLoginAt }).from(users).where(eq(users.id, person.userId)) : [];

  // Access History: access.* events on the person, plus the linked login's sign-ins (§9). Not attendance.
  const who: SQL[] = [and(eq(auditLog.entity, "person"), eq(auditLog.entityId, person.id), like(auditLog.action, "access.%"))!];
  if (person.userId) who.push(and(eq(auditLog.actorUserId, person.userId), inArray(auditLog.action, ["auth.sign_in"]))!);
  const history = await tx
    .select({ at: auditLog.createdAt, action: auditLog.action, meta: auditLog.meta, actor: users.name })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorUserId))
    .where(or(...who))
    .orderBy(desc(auditLog.createdAt))
    .limit(50);

  const available = availableMobileModules(org.plan, person.personType);
  return {
    org,
    custom: person.clockPolicy,
    policy: effectivePolicy(org.defaults, person.clockPolicy),
    available,
    modules: effectiveModules(available, org.defaults, person.mobileModules),
    modulesCustom: person.mobileModules !== null,
    invite: invite ?? null,
    login: login ?? null,
    status: appStatus({
      mobileAccess: person.mobileAccess,
      hasLogin: !!person.userId,
      systemAccessDate: person.systemAccessDate,
      today,
      invite: invite ? { expiresAt: invite.expiresAt, acceptedAt: invite.acceptedAt, revokedAt: invite.revokedAt, deliveryFailed: delivery?.status === "failed" } : null,
    }),
    history,
  };
}
export type PersonAccess = Awaited<ReturnType<typeof loadAccess>>;
