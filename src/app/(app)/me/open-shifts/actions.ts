"use server";

import { and, eq, gt, gte, inArray, isNull, lt, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withTenant } from "@/db";
import { auditLog, leaveRequests, shiftClaims, shifts } from "@/db/schema";
import { assignmentIssues, blocking } from "@/lib/documents/compliance";
import { myEmployee } from "@/lib/people/employee";
import { notify } from "@/lib/notifications";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";

/** EW5: ask to take an open shift. A manager approves one claim from the roster. */
export async function claimShift(shiftId: string) {
  const { user, active } = await requireRole("employee");
  const error = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return "unlinked";
    const [shift] = await tx
      .select()
      .from(shifts)
      .where(and(eq(shifts.id, shiftId), isNull(shifts.employeeId), eq(shifts.status, "published"), gt(shifts.startsAt, new Date())));
    if (!shift) return "gone";
    const clash = await tx
      .select({ id: shifts.id })
      .from(shifts)
      .where(and(eq(shifts.employeeId, me.e.id), lt(shifts.startsAt, shift.endsAt), gt(shifts.endsAt, shift.startsAt)));
    if (clash.length) return "clash";
    const day = ymdIn(shift.startsAt);
    const away = await tx
      .select({ id: leaveRequests.id })
      .from(leaveRequests)
      .where(and(eq(leaveRequests.employeeId, me.e.id), inArray(leaveRequests.status, ["pending", "approved"]), lte(leaveRequests.startDate, day), gte(leaveRequests.endDate, day)));
    if (away.length) return "leave";
    // A "block" required document that's missing or expired stops the claim (warnings are left for the manager).
    if (blocking(await assignmentIssues(tx, me.e.id, { siteId: shift.siteId, role: shift.role, day })).length) return "documents";
    const [row] = await tx
      .insert(shiftClaims)
      .values({ tenantId: active.tenantId, shiftId, employeeId: me.e.id })
      .onConflictDoUpdate({ target: [shiftClaims.shiftId, shiftClaims.employeeId], set: { status: "pending", decidedAt: null, decidedBy: null } })
      .returning({ id: shiftClaims.id });
    await notify(
      tx,
      active.tenantId,
      { roles: ["manager", "admin"] },
      {
        kind: "approval",
        title: `${me.e.firstName} ${me.e.lastName} claimed an open shift`,
        detail: new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Australia/Sydney" }).format(
          shift.startsAt,
        ),
        href: `/roster?week=${day}&shift=${shift.id}`,
        exceptUserId: user.id,
      },
    );
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "shift.claim", entity: "shift", entityId: shiftId, meta: { claim: row.id } });
    return null;
  });
  revalidatePath("/me/open-shifts");
  revalidatePath("/roster");
  redirect(error ? `/me/open-shifts?error=${error}` : "/me/open-shifts?tab=claims&claimed=1");
}

export async function withdrawClaim(claimId: string) {
  const { user, active } = await requireRole("employee");
  await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return;
    await tx
      .update(shiftClaims)
      .set({ status: "withdrawn" })
      .where(and(eq(shiftClaims.id, claimId), eq(shiftClaims.employeeId, me.e.id), eq(shiftClaims.status, "pending")));
  });
  revalidatePath("/me/open-shifts");
  revalidatePath("/roster");
  redirect("/me/open-shifts?tab=claims");
}
