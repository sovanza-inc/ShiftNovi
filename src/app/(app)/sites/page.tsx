import { count, eq } from "drizzle-orm";
import { MapPin } from "lucide-react";
import Link from "next/link";
import { buttonClass, Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { employees, sites, teams, users } from "@/db/schema";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Sites & teams" };

/** Figma O1 (sites) and O3 (teams). */
export default async function SitesPage() {
  const { active } = await requireRole("admin");
  const [siteRows, teamRows] = await withTenant(active.tenantId, (tx) =>
    sequential([
      tx
        .select({ s: sites, people: count(employees.id) })
        .from(sites)
        .leftJoin(employees, eq(employees.siteId, sites.id))
        .groupBy(sites.id)
        .orderBy(sites.name),
      tx
        .select({ t: teams, site: sites.name, manager: users.name, people: count(employees.id) })
        .from(teams)
        .leftJoin(sites, eq(sites.id, teams.siteId))
        .leftJoin(users, eq(users.id, teams.managerUserId))
        .leftJoin(employees, eq(employees.teamId, teams.id))
        .groupBy(teams.id, sites.name, users.name)
        .orderBy(teams.name),
    ]),
  );

  return (
    <>
      <PageHeader
        title="Sites"
        meta={`${siteRows.length} site${siteRows.length === 1 ? "" : "s"} · Addresses, clock-in boundaries and labour budgets.`}
        actions={
          <Link href="#teams" className={buttonClass.secondary}>
            View teams
          </Link>
        }
      />

      <Card className="overflow-hidden">
        {siteRows.length === 0 ? (
          <EmptyState icon={<MapPin className="size-5" />} title="No sites yet" detail="Sites hold the address, clock-in boundary and labour budget for each workplace." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                  <th className="h-8 px-4 font-medium">Site</th>
                  <th className="px-3 font-medium">Address</th>
                  <th className="px-3 font-medium">Timezone</th>
                  <th className="px-3 font-medium">Employees</th>
                  <th className="px-3 font-medium">Boundary</th>
                  <th className="px-3 font-medium">Budget</th>
                  <th className="px-4 font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {siteRows.map(({ s, people }) => (
                  <tr key={s.id} className="h-12 border-b border-line-soft">
                    <td className="px-4 text-[13px] font-medium text-ink">{s.name}</td>
                    <td className="px-3 text-ink">{s.address ?? "—"}</td>
                    <td className="px-3 text-ink">{s.timezone}</td>
                    <td className="px-3 text-ink">{people}</td>
                    <td className="px-3 text-ink">{s.radiusM} m</td>
                    <td className="px-3 text-ink">{s.budgetHours ? `${s.budgetHours} h` : "—"}</td>
                    <td className="px-4">
                      {s.latitude && s.longitude ? (
                        <a href={`https://www.google.com/maps?q=${s.latitude},${s.longitude}`} target="_blank" rel="noreferrer" className={cn(buttonClass.secondary, "h-8 px-3 text-xs")}>
                          View on map
                        </a>
                      ) : (
                        <span className="text-subtle">No location</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex h-10 items-center px-4 text-[11px] text-subtle">
          {siteRows.length} record{siteRows.length === 1 ? "" : "s"}
          <span className="flex-1" />
          Updated just now
        </div>
      </Card>

      <h2 id="teams" className="mt-8 mb-3 scroll-mt-20 text-[15px] font-semibold">
        Teams
      </h2>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs whitespace-nowrap">
            <thead>
              <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                <th className="h-8 px-4 font-medium">Team</th>
                <th className="px-3 font-medium">Site</th>
                <th className="px-3 font-medium">Manager</th>
                <th className="px-4 font-medium">People</th>
              </tr>
            </thead>
            <tbody>
              {teamRows.map(({ t, site, manager, people }) => (
                <tr key={t.id} className="h-12 border-b border-line-soft last:border-0">
                  <td className="px-4 text-[13px] font-medium text-ink">{t.name}</td>
                  <td className="px-3 text-ink">{site ?? "All sites"}</td>
                  <td className="px-3 text-ink">{manager ?? "—"}</td>
                  <td className="px-4 text-ink">{people}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
