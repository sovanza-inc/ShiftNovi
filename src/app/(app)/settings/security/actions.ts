"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { ActionFormState } from "@/components/ui";
import { asSystem } from "@/db";
import { auditLog, users } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { toE164 } from "@/lib/people/rules";

/** Mobile number for SMS verification codes (admins). Blank removes it. */
export async function saveMfaPhone(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const raw = String(form.get("phone") ?? "").trim();
  let phone: string | null = null;
  if (raw) {
    const e164 = toE164("61", raw);
    if (!e164.ok) return { error: e164.error };
    phone = e164.value;
  }
  await asSystem(async (tx) => {
    await tx.update(users).set({ phone }).where(eq(users.id, user.id));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "auth.mfa_phone", entity: "user", entityId: user.id, meta: { set: Boolean(phone) } });
  });
  revalidatePath("/settings/security");
  return { ok: phone ? "Mobile number saved for SMS codes." : "Mobile number removed." };
}

/** Forget the authenticator app (lost phone, new device). The next sign-in can set it up again. */
export async function resetAuthenticator() {
  const { user, active } = await requireRole("admin");
  await asSystem(async (tx) => {
    await tx.update(users).set({ mfaSecret: null, mfaEnabled: false }).where(eq(users.id, user.id));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "auth.mfa_reset", entity: "user", entityId: user.id });
  });
  revalidatePath("/settings/security");
}
