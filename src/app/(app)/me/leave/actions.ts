"use server";

import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { type Tx, withTenant } from "@/db";
import { auditLog, employees, leaveBalances, leaveRequests, leaveTypes } from "@/db/schema";
import { publishedShifts } from "@/lib/leave";
import { leaveHours, leaveRange } from "@/lib/leave/calc";
import { requireRole } from "@/lib/auth/session";
import { notify } from "@/lib/notifications";
import { DEFAULT_TZ, addDays, ymdIn } from "@/lib/dates";

export type LeaveFormState = { error?: string };

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.");
const schema = z.object({
  leaveTypeId: z.string().uuid("Choose a leave type."),
  startDate: ymd,
  endDate: ymd,
  partDay: z.literal("on").optional(),
  partHours: z.coerce.number().min(0.5, "Part days are at least half an hour.").max(12).optional().or(z.literal("")),
  note: z.string().trim().max(300).optional(),
});

async function me(tx: Tx, userId: string) {
  const [e] = await tx.select().from(employees).where(eq(employees.userId, userId)).limit(1);
  return e ?? null;
}

/** L1 / EW8: request leave. Hours come from the roster; overlapping requests and over-balance requests are refused. */
export async function requestLeave(_prev: LeaveFormState, form: FormData): Promise<LeaveFormState> {
  const { user, active } = await requireRole("employee");
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;
  const today = ymdIn(new Date());
  if (v.endDate < v.startDate) return { error: "The end date is before the start date." };
  if (v.startDate < addDays(today, -14)) return { error: "Leave can be requested up to two weeks after the day. Talk to your manager for anything older." };
  if (v.endDate > addDays(v.startDate, 59)) return { error: "Requests can cover up to 60 days. Split longer leave into separate requests." };
  const partDay = !!v.partDay && v.startDate === v.endDate;
  if (v.partDay && v.startDate !== v.endDate) return { error: "A part day must start and end on the same date." };
  if (partDay && typeof v.partHours !== "number") return { error: "Enter the hours for the part day." };

  const result = await withTenant(active.tenantId, async (tx) => {
    const emp = await me(tx, user.id);
    if (!emp) return { error: "Your login isn't linked to an employee record yet." };
    const [type] = await tx
      .select()
      .from(leaveTypes)
      .where(and(eq(leaveTypes.id, v.leaveTypeId), eq(leaveTypes.active, true)));
    if (!type) return { error: "Choose a leave type." };
    const clash = await tx
      .select({ id: leaveRequests.id })
      .from(leaveRequests)
      .where(and(eq(leaveRequests.employeeId, emp.id), inArray(leaveRequests.status, ["pending", "approved"]), lte(leaveRequests.startDate, v.endDate), gte(leaveRequests.endDate, v.startDate)));
    if (clash.length) return { error: "You already have leave requested for some of these dates." };

    const calc = leaveHours({
      start: v.startDate,
      end: v.endDate,
      partDayHours: partDay ? (v.partHours as number) : null,
      shifts: await publishedShifts(tx, [emp.id], v.startDate, v.endDate),
      tz: DEFAULT_TZ,
    });
    if (calc.hours <= 0) return { error: "These dates are all days you don't work, so there's nothing to request." };
    if (type.tracksBalance) {
      const [bal] = await tx
        .select()
        .from(leaveBalances)
        .where(and(eq(leaveBalances.employeeId, emp.id), eq(leaveBalances.leaveTypeId, type.id)));
      if (bal && calc.hours > Number(bal.hours))
        return { error: `This needs ${calc.hours.toFixed(1)} h but your ${type.name.toLowerCase()} balance is ${Number(bal.hours).toFixed(1)} h. Talk to your manager, or choose unpaid leave.` };
    }
    const [row] = await tx
      .insert(leaveRequests)
      .values({ tenantId: active.tenantId, employeeId: emp.id, leaveTypeId: type.id, startDate: v.startDate, endDate: v.endDate, hours: calc.hours.toFixed(2), partDay, note: v.note || null })
      .returning({ id: leaveRequests.id });
    await notify(
      tx,
      active.tenantId,
      { roles: ["manager", "admin"] },
      {
        kind: "approval",
        title: `${emp.firstName} ${emp.lastName} requested leave`,
        detail: `${type.name} · ${leaveRange(v.startDate, v.endDate)} · ${calc.hours.toFixed(1)} h${calc.affectedShiftIds.length ? ` · ${calc.affectedShiftIds.length} rostered shift${calc.affectedShiftIds.length === 1 ? "" : "s"} affected` : ""}`,
        href: "/leave",
        exceptUserId: user.id,
      },
    );
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: "leave.request",
      entity: "leave_request",
      entityId: row.id,
      meta: { type: type.name, start: v.startDate, end: v.endDate, hours: calc.hours, affectedShifts: calc.affectedShiftIds.length },
    });
    return null;
  });
  if (result) return result;
  revalidatePath("/me/leave");
  revalidatePath("/leave", "layout");
  redirect("/me/leave?sent=1");
}

/** Employees can withdraw a request until a manager decides it. */
export async function cancelLeave(id: string) {
  const { user, active } = await requireRole("employee");
  await withTenant(active.tenantId, async (tx) => {
    const emp = await me(tx, user.id);
    if (!emp) return;
    const updated = await tx
      .update(leaveRequests)
      .set({ status: "cancelled" })
      .where(and(eq(leaveRequests.id, id), eq(leaveRequests.employeeId, emp.id), eq(leaveRequests.status, "pending")))
      .returning({ id: leaveRequests.id });
    if (updated.length) await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "leave.cancel", entity: "leave_request", entityId: id });
  });
  revalidatePath("/me/leave");
  revalidatePath("/leave", "layout");
  redirect("/me/leave");
}
