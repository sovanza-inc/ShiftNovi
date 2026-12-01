import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNotNull, isNull } from "drizzle-orm";
import { asSystem, type Tx } from "@/db";
import { auditLog, employees, memberships, mfaChallenges, type MfaMethod, tenants, users } from "@/db/schema";
import { queueMessage, smsConnected, emailConnected, showDevCodes } from "@/lib/messaging";
import { newTotpSecret, verifyTotp } from "./totp";

// A2: admins (and platform super admins) confirm every sign-in with a second factor. Staff don't.
// Flow: password checked -> challenge row + httpOnly cookie -> method chosen -> code checked -> Auth.js signs in with the challenge.

export const MFA_COOKIE = "sn_mfa";
export const CHALLENGE_TTL_MS = 10 * 60_000;
export const MAX_ATTEMPTS = 5;
export const RESEND_AFTER_MS = 30_000;

export async function requiresMfa(tx: Tx, userId: string) {
  const [u] = await tx.select({ sa: users.isSuperAdmin }).from(users).where(eq(users.id, userId));
  if (u?.sa) return true;
  const admin = await tx
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.role, "admin")))
    .limit(1);
  return admin.length > 0;
}

export async function startChallenge(tx: Tx, userId: string) {
  const [c] = await tx
    .insert(mfaChallenges)
    .values({ userId, expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS) })
    .returning({ id: mfaChallenges.id });
  return c.id;
}

const hashCode = (challengeId: string, code: string) =>
  createHmac("sha256", process.env.AUTH_SECRET ?? "dev")
    .update(`${challengeId}:${code}`)
    .digest("hex");

/** "+61412345678" -> "•••• 678", "asad@acme.com.au" -> "a•••@acme.com.au" */
export const maskPhone = (p: string) => `•••• ${p.slice(-3)}`;
export const maskEmail = (e: string) => e.replace(/^(.).*?@/, "$1•••@");

/** The live challenge for a cookie value, with what the verify screen needs. Null when missing, expired, used or locked. */
export async function loadChallenge(id: string | undefined) {
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) return null;
  return asSystem(async (tx) => {
    const [c] = await tx
      .select()
      .from(mfaChallenges)
      .where(and(eq(mfaChallenges.id, id), isNull(mfaChallenges.consumedAt), gt(mfaChallenges.expiresAt, new Date())));
    if (!c || c.attempts >= MAX_ATTEMPTS) return null;
    const [u] = await tx.select().from(users).where(eq(users.id, c.userId));
    if (!u) return null;
    // SMS goes to the account mobile, or the linked employee record's phone.
    const [emp] = u.phone ? [] : await tx.select({ phone: employees.phone }).from(employees).where(eq(employees.userId, u.id)).limit(1);
    const [ws] = await tx
      .select({ name: tenants.name })
      .from(memberships)
      .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
      .where(and(eq(memberships.userId, u.id), eq(memberships.role, "admin")))
      .limit(1);
    const phone = u.phone ?? emp?.phone ?? null;
    return {
      challenge: c,
      user: { id: u.id, email: u.email, name: u.name, isSuperAdmin: u.isSuperAdmin, lastMethod: u.mfaMethod, hasAuthenticator: Boolean(u.mfaSecret && u.mfaEnabled) },
      phone,
      workspace: ws?.name ?? (u.isSuperAdmin ? "ShiftNovi platform" : null),
      // In production a method is only offered when it can actually deliver.
      available: { sms: Boolean(phone) && (smsConnected() || showDevCodes()), email: emailConnected() || showDevCodes(), totp: true } satisfies Record<MfaMethod, boolean>,
    };
  });
}
export type LoadedChallenge = NonNullable<Awaited<ReturnType<typeof loadChallenge>>>;

/** Pick a method. SMS / email send a code now; the authenticator either asks for its code or starts enrolment. */
export async function chooseMethod(ch: LoadedChallenge, method: MfaMethod) {
  if (!ch.available[method]) return "That method isn't available for your account.";
  return asSystem(async (tx) => {
    if (method === "totp") {
      await tx
        .update(mfaChallenges)
        .set({ method, codeHash: null, pendingSecret: ch.user.hasAuthenticator ? null : newTotpSecret() })
        .where(eq(mfaChallenges.id, ch.challenge.id));
      return null;
    }
    return sendCode(tx, ch, method);
  });
}

export async function resendCode(ch: LoadedChallenge) {
  if (ch.challenge.method !== "sms" && ch.challenge.method !== "email") return "Choose a method first.";
  if (ch.challenge.codeSentAt && Date.now() - ch.challenge.codeSentAt.getTime() < RESEND_AFTER_MS) return "Wait a few seconds before asking for another code.";
  const method = ch.challenge.method;
  return asSystem((tx) => sendCode(tx, ch, method));
}

async function sendCode(tx: Tx, ch: LoadedChallenge, method: "sms" | "email") {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await tx
    .update(mfaChallenges)
    .set({ method, codeHash: hashCode(ch.challenge.id, code), codeSentAt: new Date(), pendingSecret: null })
    .where(eq(mfaChallenges.id, ch.challenge.id));
  const body = `Your ShiftNovi verification code is ${code}. It expires in 10 minutes. If you didn't try to sign in, change your password.`;
  await queueMessage(tx, {
    channel: method,
    to: method === "sms" ? ch.phone! : ch.user.email,
    subject: method === "email" ? "Your ShiftNovi verification code" : undefined,
    body,
    purpose: "mfa_code",
    userId: ch.user.id,
  });
  return null;
}

/** Check a code. On success the challenge is marked verified (Auth.js consumes it) and the method is remembered. */
export async function verifyCode(ch: LoadedChallenge, code: string): Promise<string | null> {
  const c = ch.challenge;
  const clean = code.replace(/\s+/g, "");
  return asSystem(async (tx) => {
    let ok = false;
    if (c.method === "totp") {
      const secret = c.pendingSecret ?? (await tx.select({ s: users.mfaSecret }).from(users).where(eq(users.id, ch.user.id)))[0]?.s;
      ok = Boolean(secret) && verifyTotp(secret!, clean);
    } else if (c.codeHash && /^\d{6}$/.test(clean)) {
      ok = timingSafeEqual(Buffer.from(c.codeHash), Buffer.from(hashCode(c.id, clean)));
    }
    if (!ok) {
      await tx
        .update(mfaChallenges)
        .set({ attempts: c.attempts + 1 })
        .where(eq(mfaChallenges.id, c.id));
      const left = MAX_ATTEMPTS - c.attempts - 1;
      return left > 0 ? `That code isn't right. ${left} attempt${left === 1 ? "" : "s"} left.` : "Too many attempts. Sign in again.";
    }
    await tx.update(mfaChallenges).set({ verifiedAt: new Date() }).where(eq(mfaChallenges.id, c.id));
    await tx
      .update(users)
      .set({ mfaMethod: c.method, ...(c.method === "totp" && c.pendingSecret ? { mfaSecret: c.pendingSecret, mfaEnabled: true } : {}) })
      .where(eq(users.id, ch.user.id));
    await tx.insert(auditLog).values({
      actorUserId: ch.user.id,
      action: c.method === "totp" && c.pendingSecret ? "auth.mfa_enrolled" : "auth.mfa_verified",
      entity: "user",
      entityId: ch.user.id,
      meta: { method: c.method },
    });
    return null;
  });
}

/** Used by Auth.js: a verified, unused, unexpired challenge for this email signs the user in exactly once. */
export async function consumeChallenge(tx: Tx, id: string, userId: string) {
  const [c] = await tx
    .update(mfaChallenges)
    .set({ consumedAt: new Date() })
    .where(and(eq(mfaChallenges.id, id), eq(mfaChallenges.userId, userId), isNotNull(mfaChallenges.verifiedAt), isNull(mfaChallenges.consumedAt), gt(mfaChallenges.expiresAt, new Date())))
    .returning({ id: mfaChallenges.id });
  return Boolean(c);
}

export async function resetMethod(ch: LoadedChallenge) {
  await asSystem((tx) => tx.update(mfaChallenges).set({ method: null, codeHash: null, pendingSecret: null }).where(eq(mfaChallenges.id, ch.challenge.id)));
}
