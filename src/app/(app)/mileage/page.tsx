import { eq } from "drizzle-orm";
import { MapPin, X } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, EmptyState, Kpi, PageHeader, PillTabs, Table, Td, Th, THead, Tr } from "@/components/ui";
import { withTenant } from "@/db";
import { employees } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { addDays } from "@/lib/dates";
import { dollars } from "@/lib/expenses/rules";
import { fmtDay } from "@/lib/format";
import { isTripStatus, kmText, listTrips, TRIP_STATUS, type TripStatus, tripTotals } from "@/lib/mileage";
import { requireModule } from "@/lib/modules";
import { periodOptions } from "@/lib/reports";

export const metadata = { title: "Mileage" };

/** The Mileage module (managers and admins): every trip, filterable by status, person and pay period. */
export default async function MileagePage({ searchParams }: PageProps<"/mileage">) {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "mileage");
  const sp = await searchParams;
  const status = typeof sp.status === "string" && isTripStatus(sp.status) ? (sp.status as TripStatus) : undefined;
  const person = typeof sp.person === "string" && /^[0-9a-f-]{36}$/.test(sp.person) ? sp.person : undefined;
  const periodStart = typeof sp.period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.period) ? sp.period : undefined;

  const data = await withTenant(active.tenantId, async (tx) => {
    const periods = await periodOptions(tx, active.tenantId);
    const chosen = periodStart ? periods.find((p) => p.value === periodStart) : undefined;
    const days = periods.length > 1 ? Math.round((Date.parse(`${periods[0].value}T00:00:00Z`) - Date.parse(`${periods[1].value}T00:00:00Z`)) / 86_400_000) : 14;
    const all = await listTrips(tx, { employeeId: person, from: chosen?.value, to: chosen ? addDays(chosen.value, days - 1) : undefined });
    const [who] = person ? await tx.select({ first: employees.firstName, last: employees.lastName }).from(employees).where(eq(employees.id, person)) : [];
    return { all, chosen, who };
  });
  const rows = status ? data.all.filter((t) => t.status === status) : data.all;
  const t = tripTotals(data.all);
  const q = (extra: Record<string, string>) => `/mileage?${new URLSearchParams({ ...(person ? { person } : {}), ...(periodStart ? { period: periodStart } : {}), ...extra })}`;
  const FILTERS: [string, string][] = [
    ["", "All"],
    ["submitted", "Awaiting approval"],
    ["approved", "Approved"],
    ["rejected", "Rejected"],
    ["withdrawn", "Withdrawn"],
  ];

  return (
    <>
      <PageHeader title="Mileage" meta={data.who ? `Showing ${data.who.first} ${data.who.last}${data.chosen ? ` · ${data.chosen.label}` : ""}` : "Review and approve mileage trips."} />
      {(data.who || data.chosen) && (
        <p className="mb-4">
          <Link href="/mileage" className="inline-flex items-center gap-1.5 rounded-full bg-pale px-3 py-1 text-xs font-medium text-primary">
            Clear filters <X className="size-3.5" aria-hidden />
          </Link>
        </p>
      )}
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Kpi label="Awaiting approval" value={t.submitted.count} foot={t.submitted.count ? kmText(t.submitted.tenthKm) : undefined} />
        <Kpi label="Approved" value={t.approved.count} foot={t.approved.count ? `${kmText(t.approved.tenthKm)} · ${dollars(t.approved.cents)}` : undefined} />
        <Kpi label="Rejected" value={t.rejected.count} />
      </div>
      <PillTabs label="Filter trips" items={FILTERS.map(([k, l]) => ({ href: q(k ? { status: k } : {}), label: l, active: (status ?? "") === k }))} />
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={<MapPin className="size-5" />} title="No trips here" detail="Trips staff enter in My mileage appear in this list." />
        ) : (
          <Table>
            <THead>
              <Th>Date</Th>
              <Th>Person</Th>
              <Th>Route</Th>
              <Th className="text-right">Distance</Th>
              <Th className="text-right">Reimbursement</Th>
              <Th>Photos</Th>
              <Th>Status</Th>
              <Th>
                <span className="sr-only">Open</span>
              </Th>
            </THead>
            <tbody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td>{fmtDay(r.tripDate)}</Td>
                  <Td>{r.person}</Td>
                  <Td className="max-w-64 truncate">
                    {r.fromPlace} to {r.toPlace}
                  </Td>
                  <Td className="text-right font-medium">{kmText(r.tenthKm)}</Td>
                  <Td className="text-right">{r.vehicleType === "personal" ? dollars(r.amountCents) : <span className="text-subtle">Company vehicle</span>}</Td>
                  <Td>{r.photos || <span className="text-warning">None</span>}</Td>
                  <Td>
                    <Badge tone={TRIP_STATUS[r.status].tone}>{TRIP_STATUS[r.status].label}</Badge>
                  </Td>
                  <Td>
                    <Link href={`/mileage/${r.id}`} className={buttonClass.row}>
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
