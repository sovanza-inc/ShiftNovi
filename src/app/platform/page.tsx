import { sql } from "drizzle-orm";
import { ArrowRight, Building2, ReceiptText, Search, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, cn, EmptyState, PageHeader } from "@/components/ui";
import { asSystem } from "@/db";
import { tenants } from "@/db/schema";
import { requireSuperAdmin } from "@/lib/auth/session";

export const metadata = { title: "Tenants" };

const statusTone = { active: "success", suspended: "danger", cancelled: "neutral" } as const;
const PLAN_NAMES: Record<string, string> = { starter: "Starter", growth: "Growth", scale: "Scale" };

/** Figma SA1: every customer organisation, with a preview of the selected one. */
export default async function TenantsPage({ searchParams }: PageProps<"/platform">) {
  await requireSuperAdmin();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";

  // Subqueries reference the outer row explicitly; an unqualified "id" would bind to the inner table.
  const rows = await asSystem((tx) =>
    tx
      .select({
        t: tenants,
        employees: sql<number>`(select count(*)::int from employees e where e.tenant_id = "tenants"."id")`,
        sites: sql<number>`(select count(*)::int from sites s where s.tenant_id = "tenants"."id")`,
        devices: sql<number>`(select count(*)::int from devices d where d.tenant_id = "tenants"."id")`,
        mainSite: sql<string | null>`(select s.address from sites s where s.tenant_id = "tenants"."id" order by s.created_at limit 1)`,
      })
      .from(tenants)
      .orderBy(tenants.name),
  );
  const filtered = q ? rows.filter((r) => r.t.name.toLowerCase().includes(q)) : rows;
  const selected = filtered.find((r) => r.t.id === sp.id) ?? filtered[0];
  const totalEmployees = rows.reduce((n, r) => n + r.employees, 0);
  const href = (id: string) => `/platform?${new URLSearchParams({ ...(q ? { q } : {}), id })}`;
  const city = (address: string | null) =>
    address
      ?.split(",")
      .at(-1)
      ?.trim()
      .replace(/\s\d{4}$/, "") ?? "";

  return (
    <>
      <PageHeader title="Customer organisations" meta="Manage workspaces, subscriptions and platform access." />

      <Card className="mb-5 grid gap-5 p-5 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { icon: Building2, label: "Organisations", value: rows.length, foot: "Across the platform", dark: true },
          { icon: Users, label: "Employees", value: totalEmployees, foot: "Across all organisations" },
          { icon: ReceiptText, label: "Plans", value: Object.keys(PLAN_NAMES).length, foot: "Stripe products to link" },
          { icon: ShieldCheck, label: "Support access", value: "Audited", foot: "Reason and duration required" },
        ].map((s) => (
          <div key={s.label} className="flex items-center gap-3">
            <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", s.dark ? "bg-navy text-white" : "bg-pale text-navy")}>
              <s.icon className="size-5" strokeWidth={1.75} />
            </span>
            <span>
              <span className="block text-[11px] text-subtle">{s.label}</span>
              <span className="block text-2xl leading-7 font-semibold text-navy">{s.value}</span>
              <span className="text-[11px] text-subtle">{s.foot}</span>
            </span>
          </div>
        ))}
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <h2 className="text-[15px] font-semibold">Organisations</h2>
            <Badge tone="neutral">{rows.length} total</Badge>
            <span className="flex-1" />
            <form className="flex h-9 w-full items-center gap-2 rounded-md border border-line bg-canvas/60 px-2.5 sm:w-64">
              <Search className="size-4 text-subtle" />
              <input
                name="q"
                defaultValue={q}
                placeholder="Search organisations…"
                aria-label="Search organisations"
                className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-subtle"
              />
            </form>
          </div>
          {filtered.length === 0 ? (
            <EmptyState icon={<Building2 className="size-5" />} title="No organisations found" detail={q ? `Nothing matches "${q}".` : "Organisations appear here when customers sign up."} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs whitespace-nowrap">
                <thead>
                  <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                    <th className="h-8 px-4 font-medium">Organisation</th>
                    <th className="px-3 font-medium">Plan</th>
                    <th className="px-3 font-medium">Employees</th>
                    <th className="px-3 font-medium">Terminals</th>
                    <th className="px-4 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(({ t, employees, sites, devices, mainSite }) => {
                    const isSel = selected?.t.id === t.id;
                    return (
                      <tr key={t.id} className={cn("h-14 border-b border-line-soft", isSel && "bg-pale/50")}>
                        <td className="px-4">
                          <Link href={href(t.id)} className="flex items-center gap-3">
                            <span className={cn("flex size-8 items-center justify-center rounded-md", isSel ? "bg-navy text-white" : "bg-pale text-navy")}>
                              <Building2 className="size-4" strokeWidth={1.75} />
                            </span>
                            <span>
                              <span className="block text-[13px] font-medium text-ink">{t.name}</span>
                              <span className="text-[11px] text-subtle">
                                {sites} site{sites === 1 ? "" : "s"}
                                {city(mainSite) ? ` · ${city(mainSite)}` : ""}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td className="px-3 text-ink">{PLAN_NAMES[t.planCode ?? ""] ?? "—"}</td>
                        <td className="px-3 text-ink">{employees}</td>
                        <td className="px-3 text-ink">{devices}</td>
                        <td className="px-4">
                          <Badge tone={statusTone[t.status]}>{t.status[0].toUpperCase() + t.status.slice(1)}</Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex h-10 items-center px-4 text-[11px] text-subtle">
            Showing {filtered.length} of {rows.length} organisations
            <span className="flex-1" />
            <Link href="/platform/usage" className={buttonClass.link}>
              View platform usage <ArrowRight className="size-4" />
            </Link>
          </div>
        </Card>

        {selected && (
          <Card className="h-fit p-5">
            <div className="flex items-center">
              <span className="text-[10px] font-medium tracking-[1px] text-subtle uppercase">Selected organisation</span>
              <span className="flex-1" />
              <Building2 className="size-5 text-navy" strokeWidth={1.75} />
            </div>
            <h3 className="mt-3 text-xl font-semibold text-navy">{selected.t.name.replace(/ Pty Ltd$/, "")}</h3>
            <p className="mt-1 text-xs text-subtle">
              {selected.t.name} · {PLAN_NAMES[selected.t.planCode ?? ""] ?? "No"} plan
            </p>
            <div className="mt-3 flex items-center border-b border-line-soft pb-4 text-[11px] text-subtle">
              <Badge tone={statusTone[selected.t.status]}>{selected.t.status[0].toUpperCase() + selected.t.status.slice(1)}</Badge>
              <span className="flex-1" />
              {selected.sites} sites · {selected.employees} employees
            </div>
            <div className="mt-4 flex items-start gap-3 rounded-lg bg-canvas/70 p-3">
              <ShieldCheck className="mt-0.5 size-5 text-navy" strokeWidth={1.75} />
              <span className="text-xs">
                <span className="block font-medium text-ink">Support access is audited</span>
                <span className="text-subtle">A reason and time limit are required. AI usage metering starts with the AI assistant.</span>
              </span>
            </div>
            <Link href="/platform/support" className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-md bg-navy text-[13px] font-medium text-white hover:bg-navy/90">
              Open tenant
            </Link>
          </Card>
        )}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="p-5">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <ShieldCheck className="size-5" strokeWidth={1.75} /> Controlled access to every workspace
          </p>
          <dl className="mt-3 grid gap-4 text-xs sm:grid-cols-3">
            {[
              ["Support sessions", "Reason + duration"],
              ["Account changes", "Recorded in audit log"],
              ["Billing", "Linked to Stripe"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-subtle">{k}</dt>
                <dd className="font-medium text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex gap-6">
            <Link href="/platform/support" className={buttonClass.link}>
              Support sessions <ArrowRight className="size-4" />
            </Link>
            <Link href="/platform/devices" className={buttonClass.link}>
              Device fleet <ArrowRight className="size-4" />
            </Link>
          </div>
        </Card>
        <Card className="p-5">
          <p className="text-[13px] font-semibold text-ink">Plans and capacity</p>
          <p className="mt-2 text-xs text-subtle">Review product limits and subscription settings before changing a customer&apos;s plan.</p>
          <Link href="/platform/plans" className={cn(buttonClass.link, "mt-4")}>
            Manage plans <ArrowRight className="size-4" />
          </Link>
        </Card>
      </div>
    </>
  );
}
