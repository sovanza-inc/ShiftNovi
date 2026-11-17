import "server-only";
import { and, desc, eq } from "drizzle-orm";
import type { Tx } from "@/db";
import { consentRecords, employees, sites, teams } from "@/db/schema";

/** The employee record linked to a login, with its site and team. Null when the login isn't linked yet. */
export async function myEmployee(tx: Tx, userId: string) {
  const [row] = await tx
    .select({ e: employees, site: sites, team: teams.name })
    .from(employees)
    .leftJoin(sites, eq(sites.id, employees.siteId))
    .leftJoin(teams, eq(teams.id, employees.teamId))
    .where(eq(employees.userId, userId))
    .limit(1);
  return row ?? null;
}

/** Latest location-consent decision (C4). Location is only read when the employee taps a clock button. */
export async function locationConsent(tx: Tx, employeeId: string) {
  const [row] = await tx
    .select({ decision: consentRecords.decision, at: consentRecords.createdAt, version: consentRecords.noticeVersion })
    .from(consentRecords)
    .where(and(eq(consentRecords.employeeId, employeeId), eq(consentRecords.kind, "location")))
    .orderBy(desc(consentRecords.createdAt))
    .limit(1);
  return row ?? null;
}

export const LOCATION_NOTICE_VERSION = "2026-11";
