import { Receipt, X } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, EmptyState, Kpi, PageHeader, PillTabs, Table, Td, Th, THead, Tr } from "@/components/ui";
import { withTenant } from "@/db";
import { employees } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { addDays } from "@/lib/dates";
import { CLAIM_STATUS, type ClaimStatus, dollars, isClaimStatus, listClaims, totals } from "@/lib/expenses";
import { fmtDay } from "@/lib/format";
import { requireModule } from "@/lib/modules";
import { periodOptions } from "@/lib/reports";
import { eq } from "drizzle-orm";

export const metadata = { title: "Expenses" };

/** The Expenses module (managers and admins): every claim, filterable by status, person and pay period. */
export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const { active } = await requireRole("manager");
  await requireModule(active.tenantId, "expenses");
  const sp = await searchParams;
  const status = typeof sp.status === "string" && isClaimStatus(sp.status) ? (sp.status as ClaimStatus) : undefined;
  const person = typeof sp.person === "string" && /^[0-9a-f-]{36}$/.test(sp.person) ? sp.person : undefined;
  const periodStart = typeof sp.period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.period) ? sp.period : undefined;

  const data = await withTenant(active.tenantId, async (tx) => {
    const periods = await periodOptions(tx, active.tenantId);
    const chosen = periodStart ? periods.find((p) => p.value === periodStart) : undefined;
    // The pay period length comes from consecutive options; fall back to 14 days.
    const days = periods.length > 1 ? Math.round((Date.parse(`${periods[0].value}T00:00:00Z`) - Date.parse(`${periods[1].value}T00:00:00Z`)) / 86_400_000) : 14;
    const all = await listClaims(tx, { employeeId: person, from: chosen?.value, to: chosen ? addDays(chosen.value, days - 1) : undefined });
    const [who] = person ? await tx.select({ first: employees.firstName, last: employees.lastName }).from(employees).where(eq(employees.id, person)) : [];
    return { all, periods, chosen, who };
  });
  const rows = status ? data.all.filter((c) => c.status === status) : data.all;
  const t = totals(data.all);
  const q = (extra: Record<string, string>) => `/expenses?${new URLSearchParams({ ...(person ? { person } : {}), ...(periodStart ? { period: periodStart } : {}), ...extra })}`;
  const FILTERS: [string, string][] = [
    ["", "All"],
    ["submitted", "Awaiting approval"],
    ["approved", "Approved"],
    ["rejected", "Rejected"],
    ["withdrawn", "Withdrawn"],
  ];

  return (
    <>
      <PageHeader title="Expenses" meta={data.who ? `Showing ${data.who.first} ${data.who.last}${data.chosen ? ` · ${data.chosen.label}` : ""}` : "Review and approve expense claims."} />
      {(data.who || data.chosen) && (
        <p className="mb-4">
          <Link href="/expenses" className="inline-flex items-center gap-1.5 rounded-full bg-pale px-3 py-1 text-xs font-medium text-primary">
            Clear filters <X className="size-3.5" aria-hidden />
          </Link>
        </p>
      )}
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Kpi label="Awaiting approval" value={t.submitted.count} foot={t.submitted.count ? dollars(t.submitted.cents) : undefined} />
        <Kpi label="Approved" value={t.approved.count} foot={t.approved.count ? dollars(t.approved.cents) : undefined} />
        <Kpi label="Rejected" value={t.rejected.count} />
      </div>
      <PillTabs label="Filter claims" items={FILTERS.map(([k, l]) => ({ href: q(k ? { status: k } : {}), label: l, active: (status ?? "") === k }))} />
      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={<Receipt className="size-5" />} title="No claims here" detail="Claims submitted by staff from My expenses appear in this list." />
        ) : (
          <Table>
            <THead>
              <Th>Date</Th>
              <Th>Person</Th>
              <Th>Category</Th>
              <Th>For</Th>
              <Th className="text-right">Amount</Th>
              <Th>Receipts</Th>
              <Th>Status</Th>
              <Th>
                <span className="sr-only">Open</span>
              </Th>
            </THead>
            <tbody>
              {rows.map((c) => (
                <Tr key={c.id}>
                  <Td>{fmtDay(c.spentOn)}</Td>
                  <Td>{c.person}</Td>
                  <Td>{c.category}</Td>
                  <Td className="max-w-64 truncate">{c.description}</Td>
                  <Td className="text-right font-medium">{dollars(c.amountCents)}</Td>
                  <Td>{c.receipts || <span className="text-warning">None</span>}</Td>
                  <Td>
                    <Badge tone={CLAIM_STATUS[c.status].tone}>{CLAIM_STATUS[c.status].label}</Badge>
                  </Td>
                  <Td>
                    <Link href={`/expenses/${c.id}`} className={buttonClass.row}>
                      {c.status === "submitted" ? "Review" : "View"}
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
