import { count, eq } from "drizzle-orm";
import { MapPin } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";
import { withTenant, sequential } from "@/db";
import { employees, sites, teams } from "@/db/schema";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Sites & teams" };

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
      tx.select().from(teams).orderBy(teams.name),
    ]),
  );

  return (
    <>
      <PageHeader title="Sites & teams" meta="Each site's clock-in boundary is checked when staff clock in from their phone." />
      <div className="grid grid-cols-3 gap-4">
        {siteRows.map(({ s, people }) => (
          <Card key={s.id} className="p-5">
            <div className="flex items-start gap-3">
              <span className="rounded-lg bg-pale p-2 text-primary">
                <MapPin className="size-5" />
              </span>
              <div>
                <p className="font-semibold">{s.name}</p>
                <p className="text-sm text-muted">{s.address ?? "No address"}</p>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
              <div>
                <dt className="text-xs text-muted">Boundary</dt>
                <dd className="font-medium">{s.radiusM} m</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">People</dt>
                <dd className="font-medium">{people}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Teams</dt>
                <dd className="font-medium">{teamRows.filter((t) => t.siteId === s.id).length}</dd>
              </div>
            </dl>
          </Card>
        ))}
      </div>
    </>
  );
}
