"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionFormState } from "@/components/ui";
import { withTenant } from "@/db";
import { auditLog, documentCategories, documentRequirements, documents, sites } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ensureCategories } from "@/lib/documents";

/** D7: admins can add their own document categories next to the six standard ones. */
export async function addCategory(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const name = String(form.get("name") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 60) return { error: "Use 2 to 60 characters for the category name." };
  return withTenant(active.tenantId, async (tx) => {
    const existing = await ensureCategories(tx, active.tenantId);
    if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase())) return { error: "That category already exists." };
    await tx.insert(documentCategories).values({ tenantId: active.tenantId, name });
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.document_category", entity: "tenant", entityId: active.tenantId, meta: { added: name } });
    revalidatePath("/settings/documents");
    return { ok: `${name} added.` };
  });
}

/** Custom categories can be removed while no document uses them. Standard ones stay. */
export async function removeCategory(id: string) {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    const [inUse] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(documents)
      .where(eq(documents.categoryId, id));
    if (inUse.n > 0) return;
    const [gone] = await tx
      .delete(documentCategories)
      .where(and(eq(documentCategories.id, id), eq(documentCategories.builtIn, false)))
      .returning({ name: documentCategories.name });
    if (gone)
      await tx
        .insert(auditLog)
        .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.document_category", entity: "tenant", entityId: active.tenantId, meta: { removed: gone.name } });
  });
  revalidatePath("/settings/documents");
}

const requirementSchema = z
  .object({
    name: z.string().trim().min(2, "Enter what's required, e.g. Working with Children Check.").max(80),
    categoryId: z.string().uuid("Choose a category."),
    docType: z.string().trim().max(80),
    scope: z.enum(["all", "site", "role"]),
    siteId: z.string(),
    role: z.string().trim().max(60),
    mode: z.enum(["warn", "block"]),
  })
  .superRefine((v, ctx) => {
    if (v.scope === "site" && !/^[0-9a-f-]{36}$/.test(v.siteId)) ctx.addIssue({ code: "custom", message: "Choose the site this applies to.", path: ["siteId"] });
    if (v.scope === "role" && v.role.length < 2) ctx.addIssue({ code: "custom", message: "Enter the shift role this applies to, e.g. Childcare.", path: ["role"] });
  });

/** D7: a document people must hold (and keep current) to be rostered on the duties it applies to. */
export async function addRequirement(_prev: ActionFormState, form: FormData): Promise<ActionFormState> {
  const { user, active } = await requireRole("admin");
  const parsed = requirementSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  return withTenant(active.tenantId, async (tx) => {
    const [cat] = await tx.select({ id: documentCategories.id }).from(documentCategories).where(eq(documentCategories.id, v.categoryId));
    if (!cat) return { error: "That category no longer exists." };
    if (v.scope === "site") {
      const [site] = await tx.select({ id: sites.id }).from(sites).where(eq(sites.id, v.siteId));
      if (!site) return { error: "That site no longer exists." };
    }
    await tx.insert(documentRequirements).values({
      tenantId: active.tenantId,
      name: v.name,
      categoryId: v.categoryId,
      docType: v.docType || null,
      scope: v.scope,
      siteId: v.scope === "site" ? v.siteId : null,
      role: v.scope === "role" ? v.role : null,
      mode: v.mode,
      createdBy: user.id,
    });
    await tx
      .insert(auditLog)
      .values({
        tenantId: active.tenantId,
        actorUserId: user.id,
        action: "settings.document_requirement",
        entity: "tenant",
        entityId: active.tenantId,
        meta: { added: v.name, scope: v.scope, mode: v.mode },
      });
    revalidatePath("/settings/documents");
    revalidatePath("/roster");
    return { ok: `${v.name} is now required.` };
  });
}

export async function removeRequirement(id: string) {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    const [gone] = await tx.delete(documentRequirements).where(eq(documentRequirements.id, id)).returning({ name: documentRequirements.name });
    if (gone)
      await tx
        .insert(auditLog)
        .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.document_requirement", entity: "tenant", entityId: active.tenantId, meta: { removed: gone.name } });
  });
  revalidatePath("/settings/documents");
  revalidatePath("/roster");
}

/** Switch a requirement between "warn" and "block" without recreating it. */
export async function setRequirementMode(id: string, mode: "warn" | "block") {
  const { user, active } = await requireRole("admin");
  await withTenant(active.tenantId, async (tx) => {
    const [row] = await tx.update(documentRequirements).set({ mode }).where(eq(documentRequirements.id, id)).returning({ name: documentRequirements.name });
    if (row)
      await tx
        .insert(auditLog)
        .values({ tenantId: active.tenantId, actorUserId: user.id, action: "settings.document_requirement", entity: "tenant", entityId: active.tenantId, meta: { changed: row.name, mode } });
  });
  revalidatePath("/settings/documents");
  revalidatePath("/roster");
}
