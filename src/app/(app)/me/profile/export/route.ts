import { and, asc, eq } from "drizzle-orm";
import { sequential, withTenant } from "@/db";
import { consentRecords, leaveRequests, leaveTypes, punches, shiftClaims, shifts, sites } from "@/db/schema";
import { myEmployee } from "@/lib/people/employee";
import { requireRole } from "@/lib/auth/session";

/**
 * EW10 "Download my data": everything ShiftNovi holds about the signed-in employee, as JSON.
 * Supports access requests under the Australian Privacy Principles (APP 12).
 */
export async function GET() {
  const { user, active } = await requireRole("employee");
  const data = await withTenant(active.tenantId, async (tx) => {
    const me = await myEmployee(tx, user.id);
    if (!me) return null;
    const id = me.e.id;
    const [p, s, l, c, claims] = await sequential([
      tx
        .select({
          at: punches.punchedAt,
          type: punches.type,
          source: punches.source,
          verifyMode: punches.verifyMode,
          latitude: punches.latitude,
          longitude: punches.longitude,
          accuracyM: punches.accuracyM,
          onSite: punches.withinGeofence,
          site: sites.name,
          correction: punches.reason,
          voidedAt: punches.voidedAt,
        })
        .from(punches)
        .leftJoin(sites, eq(sites.id, punches.siteId))
        .where(eq(punches.employeeId, id))
        .orderBy(asc(punches.punchedAt)),
      tx
        .select({ startsAt: shifts.startsAt, endsAt: shifts.endsAt, breakMinutes: shifts.breakMinutes, role: shifts.role, site: sites.name })
        .from(shifts)
        .innerJoin(sites, eq(sites.id, shifts.siteId))
        .where(and(eq(shifts.employeeId, id), eq(shifts.status, "published")))
        .orderBy(asc(shifts.startsAt)),
      tx
        .select({
          type: leaveTypes.name,
          start: leaveRequests.startDate,
          end: leaveRequests.endDate,
          hours: leaveRequests.hours,
          status: leaveRequests.status,
          note: leaveRequests.note,
          decisionComment: leaveRequests.decisionComment,
        })
        .from(leaveRequests)
        .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.leaveTypeId))
        .where(eq(leaveRequests.employeeId, id)),
      tx
        .select({ kind: consentRecords.kind, version: consentRecords.noticeVersion, decision: consentRecords.decision, channel: consentRecords.channel, at: consentRecords.createdAt })
        .from(consentRecords)
        .where(eq(consentRecords.employeeId, id)),
      tx.select({ status: shiftClaims.status, at: shiftClaims.createdAt }).from(shiftClaims).where(eq(shiftClaims.employeeId, id)),
    ]);
    const e = me.e;
    return {
      exportedAt: new Date().toISOString(),
      workspace: active.tenantName,
      note: "Biometric templates (face, fingerprint) are stored only on the site terminal and are never sent to ShiftNovi, so they are not in this file.",
      profile: {
        code: e.code,
        firstName: e.firstName,
        lastName: e.lastName,
        jobTitle: e.jobTitle,
        email: e.email,
        phone: e.phone,
        address: e.address,
        emergencyContact: e.emergencyContact,
        site: me.site?.name ?? null,
        team: me.team,
        startedOn: e.startedOn,
        status: e.status,
      },
      punches: p,
      shifts: s,
      leave: l,
      shiftClaims: claims,
      consents: c,
    };
  });
  if (!data) return new Response("Your login isn't linked to an employee record.", { status: 404 });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="shiftnovi-my-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
}
