import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { sequential, type Tx } from "@/db";
import { consentRecords, employees, sites, tenants } from "@/db/schema";
import { locationSettings } from "@/lib/settings";

/** S1 / S2: each active employee's latest biometric and location decisions, and totals for the current notice. */
export async function consentOverview(tx: Tx, tenantId: string) {
  const [[tenant], staff, records] = await sequential([
    tx.select().from(tenants).where(eq(tenants.id, tenantId)),
    tx
      .select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName, photoUrl: employees.photoUrl, site: sites.name })
      .from(employees)
      .leftJoin(sites, eq(sites.id, employees.siteId))
      .where(eq(employees.status, "active"))
      .orderBy(asc(employees.firstName)),
    tx.select().from(consentRecords).orderBy(desc(consentRecords.createdAt)),
  ]);
  const settings = locationSettings(tenant.locationSettings);
  const current = String(settings.noticeVersion);
  const rows = staff.map((e) => {
    const latest = (kind: "biometric" | "location") => records.find((r) => r.employeeId === e.id && r.kind === kind) ?? null;
    const location = latest("location");
    return {
      ...e,
      biometric: latest("biometric"),
      location,
      // Accepting an older version doesn't count once a new notice is published.
      locationState: !location ? "pending" : location.noticeVersion !== current ? "outdated" : location.decision,
    };
  });
  const tally = (s: string) => rows.filter((r) => r.locationState === s).length;
  return {
    settings,
    rows,
    location: { accepted: tally("accepted"), declined: tally("declined") + tally("withdrawn"), pending: tally("pending") + tally("outdated") },
    biometric: { acknowledged: rows.filter((r) => r.biometric?.decision === "accepted").length, total: rows.length },
  };
}
