"use server";

import { and, eq, gt, gte, inArray, lt, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { withTenant } from "@/db";
import { auditLog, availabilityPeriods, employees, leaveRequests, shiftClaims, shifts, sites } from "@/db/schema";
import { shiftTimes } from "@/lib/roster";
import { assignmentIssues, blocking as blockingIssues, issueText, shiftIssues } from "@/lib/documents/compliance";
import { requireRole } from "@/lib/auth/session";
import { notify } from "@/lib/notifications";
import { DEFAULT_TZ, addDays, ymdIn, zonedToUtc } from "@/lib/dates";

export type ShiftFormState = { error?: string };

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour times like 08:00.");
const shiftSchema = z.object({
  id: z.string().uuid().optional().or(z.literal("")),
  week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a day."),
  siteId: z.string().uuid("Choose a site."),
  employeeId: z.string().uuid().optional().or(z.literal("")),
  start: time,
  end: time,
  breakMinutes: z.coerce.number().int().min(0).max(180),
  role: z.string().trim().max(60).optional(),
  filter: z.string().optional(),
});

const back = (week: string, filter?: string) => `/roster?week=${week}${filter ? `&site=${filter}` : ""}`;

/** R2: add or edit a shift. Every change is saved as a draft until the roster is published. */
export async function saveShift(_prev: ShiftFormState, form: FormData): Promise<ShiftFormState> {
  const { user, active } = await requireRole("manager");
  const parsed = shiftSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const v = parsed.data;

  let warned = false;
  const result = await withTenant(active.tenantId, async (tx) => {
    const [site] = await tx.select().from(sites).where(eq(sites.id, v.siteId));
    if (!site) return { error: "Choose a site." };
    if (v.employeeId) {
      const [emp] = await tx.select({ id: employees.id }).from(employees).where(eq(employees.id, v.employeeId));
      if (!emp) return { error: "Choose an employee." };
    }
    const times = shiftTimes(v.day, v.start, v.end, site.timezone);
    if (!times) return { error: "Check the start and end times." };
    const hours = (times.endsAt.getTime() - times.startsAt.getTime()) / 3600_000;
    if (hours > 16) return { error: "Shifts can't be longer than 16 hours." };
    if (v.breakMinutes / 60 >= hours) return { error: "The break is longer than the shift." };

    // Warn about double-booking the same person.
    if (v.employeeId) {
      const clash = await tx
        .select({ id: shifts.id })
        .from(shifts)
        .where(and(eq(shifts.employeeId, v.employeeId), lt(shifts.startsAt, times.endsAt), gt(shifts.endsAt, times.startsAt)));
      if (clash.some((c) => c.id !== v.id)) return { error: "This person already has a shift that overlaps these times." };
      const away = await tx
        .select({ partDay: leaveRequests.partDay })
        .from(leaveRequests)
        .where(and(eq(leaveRequests.employeeId, v.employeeId), eq(leaveRequests.status, "approved"), lte(leaveRequests.startDate, v.day), gte(leaveRequests.endDate, v.day)));
      if (away.some((l) => !l.partDay)) return { error: "This person is on approved leave that day. Roster someone else or make it an open shift." };
      // Availability (People › Availability): unavailable periods and blocking work restrictions stop the shift.
      const unavailable = await tx
        .select({ details: availabilityPeriods.details })
        .from(availabilityPeriods)
        .where(and(eq(availabilityPeriods.employeeId, v.employeeId), eq(availabilityPeriods.type, "unavailable"), lte(availabilityPeriods.startDate, v.day), gte(availabilityPeriods.endDate, v.day)));
      if (unavailable.length) return { error: `This person is unavailable that day${unavailable[0].details ? ` (${unavailable[0].details})` : ""}. Roster someone else or make it an open shift.` };
      const [who] = await tx.select({ r: employees.workRestrictions }).from(employees).where(eq(employees.id, v.employeeId));
      const blocking = (who?.r ?? []).find((r) => r.mode === "block" && (!r.from || r.from <= v.day) && (!r.until || r.until >= v.day));
      if (blocking) return { error: `Work restriction: ${blocking.text}` };
      // Required documents (Settings → Documents): "block" stops the shift, "warn" saves it and flags it on the roster.
      const docIssues = await assignmentIssues(tx, v.employeeId, { siteId: site.id, role: v.role || null, day: v.day });
      const stop = blockingIssues(docIssues);
      if (stop.length) return { error: `Missing required documents for this duty: ${issueText(stop)}. Roster someone else, or update their documents first.` };
      warned = docIssues.length > 0;
    }

    const values = { siteId: site.id, employeeId: v.employeeId || null, ...times, breakMinutes: v.breakMinutes, role: v.role || null, status: "draft" as const };
    if (v.id) await tx.update(shifts).set(values).where(eq(shifts.id, v.id));
    else await tx.insert(shifts).values({ tenantId: active.tenantId, ...values });
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: v.id ? "shift.update" : "shift.create",
      entity: "shift",
      entityId: v.id || null,
      meta: { day: v.day, start: v.start, end: v.end },
    });
    return null;
  });
  if (result) return result;
  revalidatePath("/roster");
  redirect(`${back(v.week, v.filter)}${warned ? "&docwarn=1" : ""}`);
}

export async function deleteShift(id: string, week: string, filter: string) {
  const { user, active } = await requireRole("manager");
  await withTenant(active.tenantId, async (tx) => {
    await tx.delete(shifts).where(eq(shifts.id, id));
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "shift.delete", entity: "shift", entityId: id });
  });
  revalidatePath("/roster");
  redirect(back(week, filter));
}

function weekRange(week: string) {
  return { from: zonedToUtc(`${week} 00:00:00`, DEFAULT_TZ)!, to: zonedToUtc(`${addDays(week, 7)} 00:00:00`, DEFAULT_TZ)! };
}

/** Copy last week's shifts into this week as drafts (skips anything already rostered at the same time). */
export async function copyLastWeek(week: string, filter: string) {
  const { user, active } = await requireRole("manager");
  const prev = weekRange(addDays(week, -7));
  const cur = weekRange(week);
  await withTenant(active.tenantId, async (tx) => {
    const siteCond = filter ? eq(shifts.siteId, filter) : undefined;
    const source = await tx
      .select()
      .from(shifts)
      .where(and(gte(shifts.startsAt, prev.from), lt(shifts.startsAt, prev.to), siteCond));
    const existing = await tx
      .select()
      .from(shifts)
      .where(and(gte(shifts.startsAt, cur.from), lt(shifts.startsAt, cur.to), siteCond));
    const key = (s: { employeeId: string | null; startsAt: Date }) => `${s.employeeId}|${s.startsAt.getTime()}`;
    const taken = new Set(existing.map(key));
    // Shift by wall-clock week so daylight-saving changes don't move start times.
    const copies = source
      .map((s) => {
        const tz = DEFAULT_TZ;
        const fmt = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz, dateStyle: "short", timeStyle: "short" }).format(d);
        const [sd, st] = fmt(s.startsAt).split(" ");
        const [ed, et] = fmt(s.endsAt).split(" ");
        return {
          tenantId: active.tenantId,
          employeeId: s.employeeId,
          siteId: s.siteId,
          teamId: s.teamId,
          startsAt: zonedToUtc(`${addDays(sd, 7)} ${st}:00`, tz)!,
          endsAt: zonedToUtc(`${addDays(ed, 7)} ${et}:00`, tz)!,
          breakMinutes: s.breakMinutes,
          role: s.role,
          status: "draft" as const,
        };
      })
      .filter((c) => !taken.has(key(c)));
    if (copies.length) await tx.insert(shifts).values(copies);
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "roster.copy_week", entity: "roster", entityId: week, meta: { copied: copies.length } });
  });
  revalidatePath("/roster");
  redirect(back(week, filter));
}

/** R3: publish every draft in the week. Staff notifications go out through the notification service (next step). */
export async function publishWeek(week: string, filter: string, form: FormData) {
  const { user, active } = await requireRole("manager");
  const { from, to } = weekRange(week);
  let blockedCount = 0;
  await withTenant(active.tenantId, async (tx) => {
    const drafts = await tx
      .select({ id: shifts.id, employeeId: shifts.employeeId, siteId: shifts.siteId, role: shifts.role, startsAt: shifts.startsAt })
      .from(shifts)
      .where(and(eq(shifts.status, "draft"), gte(shifts.startsAt, from), lt(shifts.startsAt, to), filter ? eq(shifts.siteId, filter) : undefined));
    if (!drafts.length) return;
    // Documents can expire after a shift was saved, so "block" requirements are checked again before publishing.
    const issues = await shiftIssues(tx, drafts);
    blockedCount = drafts.filter((d) => blockingIssues(issues.get(d.id) ?? []).length).length;
    if (blockedCount) return;
    await tx
      .update(shifts)
      .set({ status: "published" })
      .where(
        inArray(
          shifts.id,
          drafts.map((d) => d.id),
        ),
      );
    if (form.get("push") || form.get("email"))
      await notify(
        tx,
        active.tenantId,
        { employeeIds: [...new Set(drafts.map((d) => d.employeeId).filter((x): x is string => !!x))] },
        { kind: "roster", title: "Your roster was updated", detail: `Week of ${week}. Check your shifts.`, href: "/me/roster" },
      );
    await tx.insert(auditLog).values({
      tenantId: active.tenantId,
      actorUserId: user.id,
      action: "roster.publish",
      entity: "roster",
      entityId: week,
      meta: {
        shifts: drafts.length,
        people: new Set(drafts.map((d) => d.employeeId).filter(Boolean)).size,
        notify: [form.get("push") ? "push" : null, form.get("email") ? "email" : null].filter(Boolean).join(", ") || "none",
      },
    });
  });
  revalidatePath("/roster");
  redirect(blockedCount ? `${back(week, filter)}&pubblocked=${blockedCount}` : `${back(week, filter)}&published=1`);
}

/** Approve one staff claim on an open shift: the shift is assigned and other claims on it are declined. */
export async function approveClaim(claimId: string, week: string, filter: string) {
  const { user, active } = await requireRole("manager");
  let claimBlocked = false;
  await withTenant(active.tenantId, async (tx) => {
    const [claim] = await tx
      .select()
      .from(shiftClaims)
      .where(and(eq(shiftClaims.id, claimId), eq(shiftClaims.status, "pending")));
    if (!claim) return;
    const [shift] = await tx.select().from(shifts).where(eq(shifts.id, claim.shiftId));
    if (!shift || shift.employeeId) return;
    const clash = await tx
      .select({ id: shifts.id })
      .from(shifts)
      .where(and(eq(shifts.employeeId, claim.employeeId), lt(shifts.startsAt, shift.endsAt), gt(shifts.endsAt, shift.startsAt)));
    if (clash.length) {
      await tx.update(shiftClaims).set({ status: "declined", decidedBy: user.id, decidedAt: new Date() }).where(eq(shiftClaims.id, claimId));
      return;
    }
    // Same document rule as rostering: a blocking requirement stops the approval and leaves the claim pending.
    const docIssues = await assignmentIssues(tx, claim.employeeId, { siteId: shift.siteId, role: shift.role, day: ymdIn(shift.startsAt) });
    if (blockingIssues(docIssues).length) {
      claimBlocked = true;
      return;
    }
    await tx.update(shifts).set({ employeeId: claim.employeeId }).where(eq(shifts.id, shift.id));
    await tx.update(shiftClaims).set({ status: "approved", decidedBy: user.id, decidedAt: new Date() }).where(eq(shiftClaims.id, claimId));
    const others = await tx
      .update(shiftClaims)
      .set({ status: "declined", decidedBy: user.id, decidedAt: new Date() })
      .where(and(eq(shiftClaims.shiftId, shift.id), eq(shiftClaims.status, "pending")))
      .returning({ employeeId: shiftClaims.employeeId });
    const when = new Intl.DateTimeFormat("en-AU", { weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Australia/Sydney" }).format(
      shift.startsAt,
    );
    await notify(tx, active.tenantId, { employeeIds: [claim.employeeId] }, { kind: "roster", title: "Your shift claim was approved", detail: `${when} is now on your roster.`, href: "/me/roster" });
    await notify(
      tx,
      active.tenantId,
      { employeeIds: others.map((o) => o.employeeId) },
      { kind: "roster", title: "An open shift you claimed was filled", detail: when, href: "/me/open-shifts?tab=claims" },
    );
    await tx.insert(auditLog).values({ tenantId: active.tenantId, actorUserId: user.id, action: "shift.claim_approve", entity: "shift", entityId: shift.id, meta: { employeeId: claim.employeeId } });
  });
  revalidatePath("/roster");
  revalidatePath("/me", "layout");
  redirect(`${back(week, filter)}${claimBlocked ? "&claimblocked=1" : ""}`);
}
