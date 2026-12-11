import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { BackLink, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { employees, sites, tenants, visitors } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { fmtDay, fmtTime } from "@/lib/format";
import { requireModule } from "@/lib/modules";
import { PrintButton } from "../../../billing/invoices/[id]/print-button";

export const metadata = { title: "Visitor badge" };

/** A printable name badge for a visitor: name, company, who they are visiting, the date and the time they arrived. */
export default async function VisitorBadgePage({ params }: PageProps<"/visitors/[id]/badge">) {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "visitors");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const data = await withTenant(active.tenantId, async (tx) => {
    const [row] = await tx
      .select({ v: visitors, hostFirst: employees.firstName, hostLast: employees.lastName, site: sites.name, company: tenants.name })
      .from(visitors)
      .leftJoin(employees, eq(employees.id, visitors.hostId))
      .leftJoin(sites, eq(sites.id, visitors.siteId))
      .innerJoin(tenants, eq(tenants.id, visitors.tenantId))
      .where(eq(visitors.id, id));
    return row ?? null;
  });
  if (!data) notFound();
  const { v } = data;
  const host = data.hostFirst ? `${data.hostFirst} ${data.hostLast}` : "";

  return (
    <>
      <div className="print:hidden">
        <BackLink href="/visitors">Visitors</BackLink>
        <PageHeader title="Visitor badge" meta="Print this and hand it to the visitor on arrival." actions={<PrintButton />} />
      </div>
      <div className="mx-auto w-full max-w-sm rounded-xl border-2 border-navy bg-white p-6 text-center print:border-black">
        <p className="rounded-md bg-navy py-1.5 text-sm font-bold tracking-[0.3em] text-white print:bg-black">VISITOR</p>
        <p className="mt-5 text-3xl leading-tight font-bold text-ink">{v.name}</p>
        {v.company && <p className="mt-1 text-base text-subtle">{v.company}</p>}
        <dl className="mt-6 grid gap-2 text-left text-sm">
          {host && (
            <div className="flex justify-between gap-3">
              <dt className="text-subtle">Visiting</dt>
              <dd className="font-medium text-ink">{host}</dd>
            </div>
          )}
          {data.site && (
            <div className="flex justify-between gap-3">
              <dt className="text-subtle">Site</dt>
              <dd className="font-medium text-ink">{data.site}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <dt className="text-subtle">Date</dt>
            <dd className="font-medium text-ink">{fmtDay(v.expectedDate)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-subtle">Arrived</dt>
            <dd className="font-medium text-ink">{v.checkedInAt ? fmtTime(v.checkedInAt) : "Not checked in yet"}</dd>
          </div>
        </dl>
        <p className="mt-6 border-t border-line pt-3 text-[11px] text-subtle">{data.company}. Please return this badge when you leave.</p>
      </div>
    </>
  );
}
