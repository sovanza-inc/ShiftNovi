import { eq } from "drizzle-orm";
import { Factory, X } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, EmptyState, Kpi, PageHeader, PillTabs, Table, Td, Th, THead, Tr } from "@/components/ui";
import { withTenant } from "@/db";
import { employees } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { addDays } from "@/lib/dates";
import { dollars } from "@/lib/expenses/rules";
import { fmtDay } from "@/lib/format";
import { requireModule } from "@/lib/modules";
import { isProductionStatus, listRecords, PRODUCTION_STATUS, type ProductionStatus, qtyText, summariseApproved, totals } from "@/lib/production";
import { periodOptions } from "@/lib/reports";

export const metadata = { title: "Production" };

/** The Production module (managers and admins): every record, filterable by status, person and pay period. */
export default async function ProductionPage({ searchParams }: PageProps<"/production">) {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "production");
  const sp = await searchParams;
  const status = typeof sp.status === "string" && isProductionStatus(sp.status) ? (sp.status as ProductionStatus) : undefined;
  const person = typeof sp.person === "string" && /^[0-9a-f-]{36}$/.test(sp.person) ? sp.person : undefined;
  const periodStart = typeof sp.period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.period) ? sp.period : undefined;

  const data = await withTenant(active.tenantId, async (tx) => {
    const periods = await periodOptions(tx, active.tenantId);
    const chosen = periodStart ? periods.find((p) => p.value === periodStart) : undefined;
    const days = periods.length > 1 ? Math.round((Date.parse(`${periods[0].value}T00:00:00Z`) - Date.parse(`${periods[1].value}T00:00:00Z`)) / 86_400_000) : 14;
    const all = await listRecords(tx, { employeeId: person, from: chosen?.value, to: chosen ? addDays(chosen.value, days - 1) : undefined });
    const [who] = person ? await tx.select({ first: employees.firstName, last: employees.lastName }).from(employees).where(eq(employees.id, person)) : [];
    return { all, chosen, who };
  });
  const rows = status ? data.all.filter((r) => r.status === status) : data.all;
  const t = totals(data.all);
  const approved = summariseApproved(data.all.map((r) => ({ status: r.status, unit: r.unit, hundredths: r.hundredths, amountCents: r.amountCents })));
  const q = (extra: Record<string, string>) => `/production?${new URLSearchParams({ ...(person ? { person } : {}), ...(periodStart ? { period: periodStart } : {}), ...extra })}`;
  const FILTERS: [string, string][] = [
    ["", "All"],
    ["submitted", "Awaiting approval"],
    ["approved", "Approved"],
    ["rejected", "Rejected"],
    ["withdrawn", "Withdrawn"],
  ];

  return (
    <>
      <PageHeader title="Production" meta={data.who ? `Showing ${data.who.first} ${data.who.last}${data.chosen ? ` · ${data.chosen.label}` : ""}` : "Review and approve production records."} />
      {(data.who || data.chosen) && (
        <p className="mb-4">
          <Link href="/production" className="inline-flex items-center gap-1.5 rounded-full bg-pale px-3 py-1 text-xs font-medium text-primary">
            Clear filters <X className="size-3.5" aria-hidden />
          </Link>
        </p>
      )}
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Kpi label="Awaiting approval" value={t.submitted.count} />
        <Kpi label="Approved" value={t.approved.count} foot={approved.units.length ? approved.units.map((u) => `${qtyText(u.hundredths)} ${u.unit}`).join(" · ") : undefined} />
        <Kpi label="Approved earnings" value={dollars(approved.cents)} />
      </div>
      <PillTabs label="Filter records" items={FILTERS.map(([k, l]) => ({ href: q(k ? { status: k } : {}), label: l, active: (status ?? "") === k }))} />
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={<Factory className="size-5" />} title="No records here" detail="Work staff record in My production appears in this list." />
        ) : (
          <Table>
            <THead>
              <Th>Date</Th>
              <Th>Person</Th>
              <Th>Activity</Th>
              <Th className="text-right">Quantity</Th>
              <Th>Reference</Th>
              <Th className="text-right">Earnings</Th>
              <Th>Status</Th>
              <Th>
                <span className="sr-only">Open</span>
              </Th>
            </THead>
            <tbody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td>{fmtDay(r.workDate)}</Td>
                  <Td>{r.person}</Td>
                  <Td>{r.activity}</Td>
                  <Td className="text-right font-medium">
                    {qtyText(r.hundredths)} {r.unit}
                  </Td>
                  <Td>{r.jobRef || "—"}</Td>
                  <Td className="text-right">{r.rateCents === null ? <span className="text-subtle">No rate</span> : dollars(r.amountCents)}</Td>
                  <Td>
                    <Badge tone={PRODUCTION_STATUS[r.status].tone}>{PRODUCTION_STATUS[r.status].label}</Badge>
                  </Td>
                  <Td>
                    <Link href={`/production/${r.id}`} className={buttonClass.row}>
                      {r.status === "submitted" ? "Review" : "View"}
                    </Link>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
