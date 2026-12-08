"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { withTenant } from "@/db";
import { auditLog, reportSchedules } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";

export type ScheduleState = { error?: string };

/** P3: save a report (and optionally its email schedule). */
export async function saveSchedule(_prev: ScheduleState, form: FormData): Promise<ScheduleState> {
  const { user, active } = await requireRole("manager");
  const parsed = z
    .object({
      id: z.string().uuid().optional().or(z.literal("")),
      name: z.string().trim().min(3, "Give the report a name.").max(80),
      type: z.enum(["timesheet", "attendance", "leave", "labour", "late", "absent", "missing", "forms", "payroll"]),
      site: z.string().uuid().optional().or(z.literal("")),
      verify: z.string().max(20).optional(),
      frequency: z.string().regex(/^(none|weekly:[1-7]|fortnightly:1)$/),
      sendAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      recipients: z.string().max(500),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const recipients = v.recipients
    .split(/[;,\s]+/)
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);
  const bad = recipients.find((r) => !z.string().email().safeParse(r).success);
  if (bad) return { error: `“${bad}” isn’t a valid email address.` };
  if (v.frequency !== "none" && !recipients.length) return { error: "Add at least one recipient, or choose “Save only”." };
  if (recipients.length > 10) return { error: "Up to 10 recipients per report." };

  const filters: Record<string, string> = {};
  if (v.site) filters.site = v.site;
  if (v.verify) filters.verify = v.verify;
  const values = { name: v.name, type: v.type, filters, frequency: v.frequency, sendAt: v.sendAt, recipients };
  await withTenant(active.tenantId, async (tx) => {
    if (v.id)
      await tx
        .update(reportSchedules)
        .set(values)
        .where(and(eq(reportSchedules.id, v.id)));
    else await tx.insert(reportSchedules).values({ tenantId: active.tenantId, ownerId: user.id, ...values });
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: v.id ? "report.schedule_update" : "report.schedule_create",
      entity: "report",
      entityId: v.id || null,
      meta: { name: v.name, frequency: v.frequency, recipients: recipients.length },
    });
  });
  revalidatePath("/reports", "layout");
  redirect("/reports?saved=1");
}

export async function deleteSchedule(id: string) {
  const { user, active } = await requireRole("manager");
  await withTenant(active.tenantId, async (tx) => {
    await tx.delete(reportSchedules).where(eq(reportSchedules.id, id));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "report.schedule_delete", entity: "report", entityId: id });
  });
  revalidatePath("/reports", "layout");
  redirect("/reports");
}
