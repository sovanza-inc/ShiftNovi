"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withTenant } from "@/db";
import { auditLog, leaveRequests, shifts } from "@/db/schema";
import { publishedShifts } from "@/lib/leave";
import { leaveHours, leaveRange } from "@/lib/leave/calc";
import { requireRole } from "@/lib/auth/session";
import { notify } from "@/lib/notifications";
import { DEFAULT_TZ } from "@/lib/dates";

const back = (filter: string, extra: string) => `/leave?status=pending${filter ? `&site=${filter}` : ""}${extra}`;

/** L5: approve a pending request. Optionally turns the person's affected shifts into open shifts so cover can be found. */
export async function approveLeave(id: string, filter: string, form: FormData) {
  const { user, active } = await requireRole("manager");
  const makeOpen = form.get("makeOpen") === "on";
  const comment =
    String(form.get("comment") ?? "")
      .trim()
      .slice(0, 300) || null;
  const done = await withTenant(active.tenantId, async (tx) => {
    const [req] = await tx
      .select()
      .from(leaveRequests)
      .where(and(eq(leaveRequests.id, id), eq(leaveRequests.status, "pending")));
    if (!req) return false;
    await tx.update(leaveRequests).set({ status: "approved", decidedBy: user.id, decidedAt: new Date(), decisionComment: comment }).where(eq(leaveRequests.id, id));
    let opened = 0;
    if (makeOpen) {
      const affected = leaveHours({ start: req.startDate, end: req.endDate, shifts: await publishedShifts(tx, [req.employeeId], req.startDate, req.endDate), tz: DEFAULT_TZ }).affectedShiftIds;
      if (affected.length && !req.partDay) {
        await tx.update(shifts).set({ employeeId: null }).where(inArray(shifts.id, affected));
        opened = affected.length;
      }
    }
    await notify(
      tx,
      active.tenantId,
      { employeeIds: [req.employeeId] },
      { kind: "approval", title: "Your leave was approved", detail: `${leaveRange(req.startDate, req.endDate)}${comment ? ` · “${comment}”` : ""}`, href: "/me/leave" },
    );
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: "leave.approve",
      entity: "leave_request",
      entityId: id,
      meta: { employeeId: req.employeeId, start: req.startDate, end: req.endDate, hours: Number(req.hours), openedShifts: opened, comment },
    });
    return true;
  });
  revalidatePath("/leave", "layout");
  revalidatePath("/roster");
  redirect(back(filter, done ? "&done=approved" : "&done=stale"));
}

export async function declineLeave(id: string, filter: string, form: FormData) {
  const { user, active } = await requireRole("manager");
  const comment = String(form.get("comment") ?? "")
    .trim()
    .slice(0, 300);
  if (comment.length < 3) redirect(back(filter, `&decline=${id}&error=comment`));
  const done = await withTenant(active.tenantId, async (tx) => {
    const updated = await tx
      .update(leaveRequests)
      .set({ status: "declined", decidedBy: user.id, decidedAt: new Date(), decisionComment: comment })
      .where(and(eq(leaveRequests.id, id), eq(leaveRequests.status, "pending")))
      .returning({ employeeId: leaveRequests.employeeId });
    if (!updated.length) return false;
    await notify(tx, active.tenantId, { employeeIds: [updated[0].employeeId] }, { kind: "approval", title: "Your leave request was declined", detail: `“${comment}”`, href: "/me/leave" });
    await tx
      .insert(auditLog)
      .values({ tenantId: active.tenantId, actorUserId: user.id, action: "leave.decline", entity: "leave_request", entityId: id, meta: { employeeId: updated[0].employeeId, comment } });
    return true;
  });
  revalidatePath("/leave", "layout");
  redirect(back(filter, done ? "&done=declined" : "&done=stale"));
}
