"use server";

import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { type Tx, withTenant } from "@/db";
import { auditLog, employees, payPeriodLocks, punches, tenants, timesheetApprovals } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { employeeTimesheet, periodTimesheets, timesheetKey } from "@/lib/timesheets";
import { DEFAULT_TZ, addDays, zonedToUtc } from "@/lib/dates";

export type PunchFormState = { error?: string };

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const punchSchema = z.object({
  intent: z.enum(["add", "edit", "remove"]),
  employeeId: z.string().uuid(),
  period: ymd,
  punchId: z.string().uuid().optional().or(z.literal("")),
  type: z.enum(["in", "out", "break_start", "break_end"]).optional(),
  day: ymd.optional(),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour time like 17:00.")
    .optional(),
  reason: z.string().trim().min(5, "Give a reason of at least a few words. It is kept in the audit trail.").max(300),
});

const detail = (employeeId: string, period: string, extra = "") => `/timesheets/${employeeId}?period=${period}${extra}`;

async function isLocked(tx: Tx, period: string) {
  const rows = await tx.select({ id: payPeriodLocks.id }).from(payPeriodLocks).where(eq(payPeriodLocks.periodStart, period));
  return rows.length > 0;
}

/** Any change to the punches means a manager has to look at the hours again. */
async function clearApproval(tx: Tx, employeeId: string, period: string) {
  await tx.delete(timesheetApprovals).where(and(eq(timesheetApprovals.employeeId, employeeId), eq(timesheetApprovals.periodStart, period)));
}

/** T4: add a missing punch, correct one, or remove a duplicate. A reason is always required; device evidence is kept. */
export async function savePunch(_prev: PunchFormState, form: FormData): Promise<PunchFormState> {
  const { user, active } = await requireRole("manager");
  const parsed = punchSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  if (v.intent !== "add" && !v.punchId) return { error: "Choose a punch to change." };
  if (v.intent !== "remove" && (!v.type || !v.day || !v.time)) return { error: "Choose the punch type, day and time." };

  const result = await withTenant(active.tenantId, async (tx) => {
    if (await isLocked(tx, v.period)) return { error: "This pay period is locked. Ask an admin to unlock it first." };
    const [emp] = await tx.select().from(employees).where(eq(employees.id, v.employeeId));
    if (!emp) return { error: "Employee not found." };
    const [original] = v.punchId
      ? await tx
          .select()
          .from(punches)
          .where(and(eq(punches.id, v.punchId), eq(punches.employeeId, emp.id), isNull(punches.voidedAt)))
      : [];
    if (v.punchId && !original) return { error: "That punch has already been changed. Refresh and try again." };

    let newId: string | null = null;
    if (v.intent !== "remove") {
      const [tenant] = await tx.select({ days: tenants.payPeriodDays }).from(tenants).where(eq(tenants.id, active.tenantId));
      if (v.day! < v.period || v.day! >= addDays(v.period, tenant.days)) return { error: "The day must be inside this pay period." };
      const punchedAt = zonedToUtc(`${v.day} ${v.time}:00`, DEFAULT_TZ)!;
      if (punchedAt > new Date()) return { error: "A punch can't be in the future." };
      const [row] = await tx
        .insert(punches)
        .values({
          tenantId: active.tenantId,
          employeeId: emp.id,
          siteId: original?.siteId ?? emp.siteId,
          punchedAt,
          type: v.type!,
          source: "manual",
          dedupeKey: `manual:${randomUUID()}`,
          reason: v.reason,
          editedBy: user.id,
        })
        .returning({ id: punches.id });
      newId = row.id;
    }
    if (original)
      await tx
        .update(punches)
        .set({ voidedAt: new Date(), replacedById: newId, reason: original.reason ?? v.reason, editedBy: original.editedBy ?? user.id })
        .where(eq(punches.id, original.id));
    await clearApproval(tx, emp.id, v.period);
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: `timesheet.punch_${v.intent}`,
      entity: "timesheet",
      entityId: timesheetKey(emp.id, v.period),
      meta: { type: v.type ?? original?.type, day: v.day, time: v.time, reason: v.reason, replaced: original?.id ?? null },
    });
    return null;
  });
  if (result) return result;
  revalidatePath("/timesheets", "layout");
  redirect(detail(v.employeeId, v.period));
}

/** Confirm weak (card / password) or off-site evidence for the period after checking with the employee or supervisor. */
export async function confirmEvidence(employeeId: string, period: string, kind: "weak_verification" | "outside_site") {
  const { user, active } = await requireRole("manager");
  await withTenant(active.tenantId, async (tx) => {
    if (await isLocked(tx, period)) return;
    const ts = await employeeTimesheet(tx, active.tenantId, employeeId, { period });
    const ex = ts?.calc.exceptions.find((e) => e.kind === kind);
    if (!ex || !("punchIds" in ex)) return;
    await tx.update(punches).set({ reviewedAt: new Date(), reviewedBy: user.id }).where(inArray(punches.id, ex.punchIds));
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: `timesheet.confirm_${kind}`,
      entity: "timesheet",
      entityId: timesheetKey(employeeId, period),
      meta: { punches: ex.punchIds.length },
    });
  });
  revalidatePath("/timesheets", "layout");
  redirect(detail(employeeId, period));
}

type ApproveResult = "approved" | "locked" | "open" | "exceptions" | "missing";
async function approveOne(tx: Tx, tenantId: string, userId: string, employeeId: string, period: string): Promise<ApproveResult> {
  const ts = await employeeTimesheet(tx, tenantId, employeeId, { period });
  if (!ts) return "missing";
  if (ts.lock) return "locked";
  if (!ts.ended) return "open";
  if (ts.calc.exceptions.length) return "exceptions";
  await clearApproval(tx, employeeId, period);
  await tx.insert(timesheetApprovals).values({ tenantId, employeeId, periodStart: period, hours: ts.calc.worked.toFixed(2), approvedBy: userId });
  await tx.insert(auditLog).values({
    tenantId,
    actorUserId: userId,
    action: "timesheet.approve",
    entity: "timesheet",
    entityId: timesheetKey(employeeId, period),
    meta: { hours: ts.calc.worked, overtime: ts.calc.overtime },
  });
  return "approved";
}

export async function approveTimesheet(employeeId: string, period: string) {
  const { user, active } = await requireRole("manager");
  const r = await withTenant(active.tenantId, (tx) => approveOne(tx, active.tenantId, user.id, employeeId, period));
  revalidatePath("/timesheets", "layout");
  redirect(detail(employeeId, period, r === "approved" ? "&approved=1" : `&error=${r}`));
}

/** T2 "Approve selected": approves the ticked rows that have no open exceptions and skips the rest. */
export async function approveSelected(period: string, filter: string, form: FormData) {
  const { user, active } = await requireRole("manager");
  const ids = form.getAll("id").filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/.test(x));
  let approved = 0;
  await withTenant(active.tenantId, async (tx) => {
    for (const id of ids) if ((await approveOne(tx, active.tenantId, user.id, id, period)) === "approved") approved++;
  });
  revalidatePath("/timesheets", "layout");
  redirect(`/timesheets?period=${period}${filter ? `&site=${filter}` : ""}&approved=${approved}&skipped=${ids.length - approved}`);
}

export async function reopenTimesheet(employeeId: string, period: string) {
  const { user, active } = await requireRole("manager");
  await withTenant(active.tenantId, async (tx) => {
    if (await isLocked(tx, period)) return;
    await clearApproval(tx, employeeId, period);
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "timesheet.reopen", entity: "timesheet", entityId: timesheetKey(employeeId, period) });
  });
  revalidatePath("/timesheets", "layout");
  redirect(detail(employeeId, period));
}

/** T5: lock a finished pay period once every timesheet in it is approved. Locked hours are final for payroll. */
export async function lockPeriod(period: string) {
  const { user, active } = await requireRole("manager");
  const error = await withTenant(active.tenantId, async (tx) => {
    const t = await periodTimesheets(tx, active.tenantId, { period });
    if (t.lock) return "locked";
    if (!t.ended) return "open";
    if (t.rows.some((r) => r.status !== "approved")) return "unapproved";
    await tx.insert(payPeriodLocks).values({ tenantId: active.tenantId, periodStart: t.period.startYmd, periodEnd: addDays(t.period.startYmd, t.period.days - 1), lockedBy: user.id });
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: "pay_period.lock",
      entity: "pay_period",
      entityId: t.period.startYmd,
      meta: { timesheets: t.rows.length, hours: t.rows.reduce((n, r) => n + r.calc.worked, 0) },
    });
    return null;
  });
  revalidatePath("/timesheets", "layout");
  redirect(`/timesheets?period=${period}${error ? `&error=${error}` : "&locked=1"}`);
}

/** Admins can reopen a locked period to correct it; the reason is audited. */
export async function unlockPeriod(period: string, form: FormData) {
  const { user, active } = await requireRole("admin");
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5) redirect(`/timesheets?period=${period}&unlock=1&error=reason`);
  await withTenant(active.tenantId, async (tx) => {
    await tx.delete(payPeriodLocks).where(eq(payPeriodLocks.periodStart, period));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "pay_period.unlock", entity: "pay_period", entityId: period, meta: { reason } });
  });
  revalidatePath("/timesheets", "layout");
  redirect(`/timesheets?period=${period}`);
}
