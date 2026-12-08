// Pure: matches each rostered shift to the clock-in that covers it, so the Late and Absent reports can be unit-tested.
import { ymdIn } from "@/lib/dates";

export type ShiftRef = { id: string; employeeId: string; siteId: string; startsAt: Date; endsAt: Date };
export type InPunch = { employeeId: string; punchedAt: Date };
export type LeaveSpan = { employeeId: string; startDate: string; endDate: string };

/** Minutes after the start that still count as on time. */
export const LATE_GRACE_MIN = 5;
/** A clock-in this long before the start still belongs to the shift. */
export const EARLY_WINDOW_MIN = 120;

const MIN = 60_000;

/**
 * For each shift, the first clock-in in [start − 2 h, end). Each punch covers one shift only, so two back-to-back shifts
 * need two clock-ins. Shifts are matched in start order.
 */
export function matchShifts(shifts: ShiftRef[], ins: InPunch[]) {
  const used = new Set<InPunch>();
  return [...shifts]
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map((shift) => {
      const from = shift.startsAt.getTime() - EARLY_WINDOW_MIN * MIN;
      const hit = ins
        .filter((p) => p.employeeId === shift.employeeId && !used.has(p) && p.punchedAt.getTime() >= from && p.punchedAt < shift.endsAt)
        .sort((a, b) => a.punchedAt.getTime() - b.punchedAt.getTime())[0];
      if (hit) used.add(hit);
      return { shift, firstIn: hit?.punchedAt ?? null };
    });
}

/** Shifts clocked into more than the grace period after the start. Minutes are whole minutes late. */
export function lateArrivals(shifts: ShiftRef[], ins: InPunch[], graceMin = LATE_GRACE_MIN) {
  return matchShifts(shifts, ins).flatMap(({ shift, firstIn }) => {
    if (!firstIn) return [];
    const late = Math.floor((firstIn.getTime() - shift.startsAt.getTime()) / MIN);
    return late > graceMin ? [{ shift, firstIn, minutesLate: late }] : [];
  });
}

/** Shifts that have ended with no clock-in at all and no approved leave covering the day. */
export function absences(shifts: ShiftRef[], ins: InPunch[], leave: LeaveSpan[], now: Date, tz: string) {
  return matchShifts(
    shifts.filter((s) => s.endsAt <= now),
    ins,
  ).flatMap(({ shift, firstIn }) => {
    if (firstIn) return [];
    const day = ymdIn(shift.startsAt, tz);
    const onLeave = leave.some((l) => l.employeeId === shift.employeeId && l.startDate <= day && day <= l.endDate);
    return onLeave ? [] : [{ shift }];
  });
}
