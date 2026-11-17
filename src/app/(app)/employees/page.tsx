import { eq } from "drizzle-orm";
import { ChevronRight, Fingerprint, Link2, Link2Off, MapPin, Search, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { Avatar, Badge, Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { devices, deviceUsers, employees, sites, teams, tenants } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";

export const metadata = { title: "Employees" };

// Plan capacity until Stripe plans are wired in (W2 / SA4).
const PLAN_LIMITS: Record<string, { name: string; employees: number }> = {
  starter: { name: "Starter plan", employees: 25 },
  growth: { name: "Growth plan", employees: 150 },
  scale: { name: "Scale plan", employees: Infinity },
};

/** Figma E1: capacity summary, searchable list and a preview of the selected person. */
export default async function EmployeesPage({ searchParams }: PageProps<"/employees">) {
  const { active } = await requireRole("admin");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";

  const [[tenant], rows, links] = await withTenant(active.tenantId, (tx) =>
    sequential([
      tx.select({ planCode: tenants.planCode }).from(tenants).where(eq(tenants.id, active.tenantId)),
      tx
        .select({ e: employees, site: sites.name, team: teams.name })
        .from(employees)
        .leftJoin(sites, eq(sites.id, employees.siteId))
        .leftJoin(teams, eq(teams.id, employees.teamId))
        .orderBy(employees.firstName, employees.lastName),
      tx.select({ employeeId: deviceUsers.employeeId, pin: deviceUsers.pin, device: devices.name, deviceId: devices.id }).from(deviceUsers).innerJoin(devices, eq(devices.id, deviceUsers.deviceId)),
    ]),
  );

  const plan = PLAN_LIMITS[tenant?.planCode ?? "growth"] ?? PLAN_LIMITS.growth;
  const activeCount = rows.filter((r) => r.e.status === "active").length;
  const used = Number.isFinite(plan.employees) ? Math.round((rows.length / plan.employees) * 100) : 0;
  const linkOf = new Map(links.filter((l) => l.employeeId).map((l) => [l.employeeId!, l]));
  const filtered = q ? rows.filter(({ e }) => `${e.firstName} ${e.lastName} ${e.email ?? ""} ${e.code}`.toLowerCase().includes(q)) : rows;
  const selected = filtered.find((r) => r.e.id === sp.id) ?? filtered[0];
  const selLink = selected ? linkOf.get(selected.e.id) : undefined;
  const href = (id: string) => `/employees?${new URLSearchParams({ ...(q ? { q } : {}), id })}`;

  return (
    <>
      <PageHeader title="Employees" meta="Manage your people, access and terminal connections." />

      <Card className="mb-5 flex flex-wrap items-center gap-x-10 gap-y-4 p-5">
        <span className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-lg bg-navy text-white">
            <Users className="size-5" strokeWidth={1.75} />
          </span>
          <span>
            <span className="text-2xl font-semibold text-navy">{rows.length}</span>
            <span className="ml-1.5 text-xs text-subtle">of {Number.isFinite(plan.employees) ? plan.employees : "unlimited"} employees</span>
            <span className="block text-[11px] text-subtle">{plan.name}</span>
          </span>
        </span>
        <span className="min-w-56 flex-1">
          <span className="flex text-[11px] text-subtle">
            Employee capacity <span className="flex-1" /> <b className="font-medium text-navy">{used}% used</b>
          </span>
          <span className="mt-1.5 block h-1 rounded-full bg-[#eaf0f5]">
            <span className="block h-1 rounded-full bg-primary" style={{ width: `${Math.min(100, used)}%` }} />
          </span>
        </span>
        <span className="text-[11px] text-subtle">
          {activeCount} active · {rows.length - activeCount} inactive or invited
        </span>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <h2 className="text-[15px] font-semibold">Active and invited</h2>
            <span className="flex-1" />
            <form className="flex h-9 w-full items-center gap-2 rounded-md border border-line bg-canvas/60 px-2.5 sm:w-64">
              <Search className="size-4 text-subtle" />
              <input
                name="q"
                defaultValue={q}
                placeholder="Search name, email or employee ID"
                aria-label="Search employees"
                className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-subtle"
              />
            </form>
          </div>
          {filtered.length === 0 ? (
            <EmptyState icon={<Users className="size-5" />} title="No matching employees" detail={`Nobody matches "${q}". Try a name, email or employee ID.`} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead>
                  <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                    <th className="h-8 px-4 font-medium">Employee</th>
                    <th className="px-3 font-medium">Site / team</th>
                    <th className="px-3 font-medium">Status</th>
                    <th className="px-3 font-medium">Terminal link</th>
                    <th className="w-10 px-4" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(({ e, site, team }) => {
                    const link = linkOf.get(e.id);
                    const isSel = selected?.e.id === e.id;
                    return (
                      <tr key={e.id} className={cn("h-14 border-b border-line-soft", isSel && "bg-pale/50")}>
                        <td className="px-4">
                          <Link href={href(e.id)} className="flex items-center gap-3">
                            <Avatar name={`${e.firstName} ${e.lastName}`} src={e.photoUrl} size={32} />
                            <span>
                              <span className="block text-[13px] font-medium text-ink">
                                {e.firstName} {e.lastName}
                              </span>
                              <span className="text-[11px] text-subtle">
                                {e.code} · {e.jobTitle}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td className="px-3">
                          <span className="block text-ink">{site ?? "—"}</span>
                          <span className="text-[11px] text-subtle">{team ?? ""}</span>
                        </td>
                        <td className="px-3">
                          <Badge tone={e.status === "active" ? "success" : e.status === "invited" ? "info" : "neutral"}>{e.status[0].toUpperCase() + e.status.slice(1)}</Badge>
                        </td>
                        <td className="px-3">
                          {link ? (
                            <span className="flex items-center gap-1.5 text-subtle">
                              <Link2 className="size-4" /> PIN {link.pin} linked
                            </span>
                          ) : (
                            <span className="flex items-center gap-1.5 text-warning">
                              <Link2Off className="size-4" /> Not linked
                            </span>
                          )}
                        </td>
                        <td className="px-4">
                          <Link href={href(e.id)} aria-label={`Preview ${e.firstName} ${e.lastName}`} className="text-navy">
                            <ChevronRight className="size-5" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex h-10 items-center px-4 text-[11px] text-subtle">
            Showing {filtered.length} of {rows.length} employees
          </div>
        </Card>

        {selected && (
          <Card className="h-fit p-5">
            <div className="flex items-center">
              <span className="text-[10px] font-medium tracking-[1px] text-subtle uppercase">Employee preview</span>
              <span className="flex-1" />
              <Badge tone={selected.e.status === "active" ? "success" : "neutral"}>{selected.e.status[0].toUpperCase() + selected.e.status.slice(1)}</Badge>
            </div>
            <div className="mt-4 flex items-center gap-4 border-b border-line-soft pb-5">
              <Avatar name={`${selected.e.firstName} ${selected.e.lastName}`} src={selected.e.photoUrl} size={56} />
              <span>
                <span className="block text-lg font-semibold text-ink">
                  {selected.e.firstName} {selected.e.lastName}
                </span>
                <span className="block text-xs text-subtle">
                  {selected.e.jobTitle}
                  {selected.team ? ` · ${selected.team}` : ""}
                </span>
                <span className="text-[11px] font-medium text-primary">{selected.e.code}</span>
              </span>
            </div>
            <dl className="mt-1">
              {[
                { icon: MapPin, label: "Primary site", value: selected.site ?? "Not assigned" },
                { icon: Fingerprint, label: "Site terminal", value: selLink ? `PIN ${selLink.pin} · ${selLink.device}` : "Not linked to a terminal PIN" },
                { icon: Link2, label: "Payroll connection", value: "Connects when payroll integration is set up" },
              ].map((r) => (
                <div key={r.label} className="flex items-start gap-3 border-b border-line-soft py-3.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-canvas text-subtle">
                    <r.icon className="size-4" strokeWidth={1.75} />
                  </span>
                  <span>
                    <dt className="text-[11px] text-subtle">{r.label}</dt>
                    <dd className="text-[13px] font-medium text-ink">{r.value}</dd>
                  </span>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[11px] text-subtle">{selected.e.email}</p>
            {selLink && (
              <Link href={`/devices/${selLink.deviceId}`} className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-md bg-navy text-[13px] font-medium text-white hover:bg-navy/90">
                View terminal link
              </Link>
            )}
          </Card>
        )}
      </div>

      <Card className="mt-5 flex items-start gap-3 p-5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-pale text-primary">
          <ShieldCheck className="size-4" strokeWidth={1.75} />
        </span>
        <span>
          <span className="block text-[13px] font-semibold text-ink">One employee record. Connected across ShiftNovi.</span>
          <span className="text-xs text-subtle">Contact details, site terminal PINs and payroll mappings stay linked. Biometric data never leaves the terminal.</span>
        </span>
      </Card>
    </>
  );
}
