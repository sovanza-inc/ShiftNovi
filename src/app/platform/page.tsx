import { sql } from "drizzle-orm";
import { Building2 } from "lucide-react";
import { Badge, Card, Kpi, PageHeader } from "@/components/ui";
import { asSystem } from "@/db";
import { tenants } from "@/db/schema";
import { requireSuperAdmin } from "@/lib/session";

export const metadata = { title: "Tenants" };

const tone = { active: "success", suspended: "danger", cancelled: "neutral" } as const;

export default async function TenantsPage() {
  await requireSuperAdmin();
  // Subqueries reference the outer row explicitly; an unqualified "id" would bind to the inner table.
  const rows = await asSystem((tx) =>
    tx
      .select({
        t: tenants,
        employees: sql<number>`(select count(*)::int from employees e where e.tenant_id = "tenants"."id")`,
        sites: sql<number>`(select count(*)::int from sites s where s.tenant_id = "tenants"."id")`,
        devices: sql<number>`(select count(*)::int from devices d where d.tenant_id = "tenants"."id")`,
        devicesOnline: sql<number>`(select count(*)::int from devices d where d.tenant_id = "tenants"."id" and d.status = 'online')`,
      })
      .from(tenants)
      .orderBy(tenants.name),
  );
  const totalEmployees = rows.reduce((n, r) => n + r.employees, 0);

  return (
    <>
      <PageHeader title="Customer organisations" meta="Every workspace on the platform. Support access and billing controls come next." />
      <div className="mb-6 grid grid-cols-3 gap-4">
        <Kpi label="Organisations" value={rows.length} />
        <Kpi label="Employees" value={totalEmployees} foot="Across all organisations" />
        <Kpi label="Terminals" value={rows.reduce((n, r) => n + r.devices, 0)} foot={`${rows.reduce((n, r) => n + r.devicesOnline, 0)} online`} />
      </div>
      <Card>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line bg-canvas/60 text-left text-xs font-medium text-muted">
              <th className="px-5 py-2.5">Organisation</th>
              <th className="px-3 py-2.5">Plan</th>
              <th className="px-3 py-2.5">Employees</th>
              <th className="px-3 py-2.5">Sites</th>
              <th className="px-3 py-2.5">Terminals</th>
              <th className="px-5 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ t, employees, sites, devices, devicesOnline }) => (
              <tr key={t.id} className="border-b border-line last:border-0">
                <td className="px-5 py-3">
                  <div className="flex items-center gap-3">
                    <span className="rounded-lg bg-pale p-2 text-primary">
                      <Building2 className="size-4" />
                    </span>
                    <div>
                      <p className="font-medium">{t.name}</p>
                      <p className="text-xs text-muted">{t.slug}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3 capitalize">{t.planCode ?? "—"}</td>
                <td className="px-3 py-3">{employees}</td>
                <td className="px-3 py-3">{sites}</td>
                <td className="px-3 py-3">
                  {devicesOnline} / {devices} online
                </td>
                <td className="px-5 py-3">
                  <Badge tone={tone[t.status]}>{t.status}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
