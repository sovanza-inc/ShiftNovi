"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db";
import { auditLog, tenants } from "@/db/schema";
import { abnDigits, isValidAbn } from "@/lib/abn";
import { requireRole } from "@/lib/auth/session";
import { saveImage } from "@/lib/files";
import { SETUP_STEPS, type SetupStepId } from "@/lib/setup-guide";

export type OrgStepState = { error?: string; fieldErrors?: Record<string, string>; ok?: boolean };

/** G1 step 1: legal name, ABN (checksum), address, optional logo (PNG/JPG, 2 MB). */
export async function saveOrgDetails(_prev: OrgStepState, form: FormData): Promise<OrgStepState> {
  const { user, active } = await requireRole("admin");
  const parsed = z
    .object({
      name: z.string().trim().min(2, "Enter your legal organisation name.").max(120),
      abn: z
        .string()
        .transform(abnDigits)
        .refine((s) => /^\d{11}$/.test(s), "An ABN has 11 digits.")
        .refine(isValidAbn, "That ABN isn't valid. Check the number."),
      address: z.string().trim().max(200),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Check the highlighted fields.", fieldErrors };
  }
  const v = parsed.data;
  const logo = form.get("logo");
  return withTenant(active.tenantId, async (tx) => {
    let logoFileId: string | undefined;
    if (logo instanceof File && logo.size > 0) {
      const saved = await saveImage(tx, { tenantId: active.tenantId, userId: user.id, file: logo, kind: "logo", maxMb: 2, noun: "logo" });
      if ("error" in saved) return { error: saved.error, fieldErrors: { logo: saved.error } };
      logoFileId = saved.id;
    }
    await tx
      .update(tenants)
      .set({ name: v.name, abn: v.abn, address: v.address || null, ...(logoFileId ? { logoFileId } : {}) })
      .where(eq(tenants.id, active.tenantId));
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.organisation", entity: "tenant", entityId: active.tenantId, meta: { name: v.name, source: "setup_guide" } });
    revalidatePath("/", "layout");
    return { ok: true };
  });
}

async function updateGuide(change: (g: { skipped?: string[]; dismissed?: boolean }) => { skipped?: string[]; dismissed?: boolean }) {
  const { active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    const [t] = await tx.select({ g: tenants.setupGuide }).from(tenants).where(eq(tenants.id, active.tenantId));
    await tx
      .update(tenants)
      .set({ setupGuide: change(t.g) })
      .where(eq(tenants.id, active.tenantId));
  });
  revalidatePath("/dashboard");
}

export async function skipSetupStep(step: SetupStepId) {
  if (!SETUP_STEPS.includes(step)) return;
  await updateGuide((g) => ({ ...g, skipped: [...new Set([...(g.skipped ?? []), step])] }));
}

export async function dismissSetupGuide() {
  await updateGuide((g) => ({ ...g, dismissed: true }));
}
