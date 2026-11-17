import { desc, eq } from "drizzle-orm";
import { Mail } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, EmptyState, Kpi, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { reportDeliveries, reportSchedules } from "@/db/schema";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Delivery log" };

const when = (d: Date) => new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Australia/Sydney" }).format(d);

/** Figma P4: every scheduled delivery and its result. */
export default async function DeliveriesPage() {
  const { active } = await requireRole("manager");
  const [rows, scheduled] = await withTenant(active.tenantId, (tx) =>
    sequential([
      tx
        .select({ d: reportDeliveries, name: reportSchedules.name })
        .from(reportDeliveries)
        .innerJoin(reportSchedules, eq(reportSchedules.id, reportDeliveries.scheduleId))
        .orderBy(desc(reportDeliveries.createdAt))
        .limit(100),
      tx.select({ id: reportSchedules.id, frequency: reportSchedules.frequency }).from(reportSchedules),
    ]),
  );
  const failed = rows.filter((r) => r.d.status !== "delivered");
  const active_ = scheduled.filter((s) => s.frequency !== "none").length;

  return (
    <>
      <PageHeader
        title="Delivery log"
        meta="Scheduled reports and the result of each delivery."
        actions={
          <Link href="/reports" className={buttonClass.secondary}>
            Back to reports
          </Link>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi label="Latest delivery" value={rows[0] ? when(rows[0].d.createdAt) : "—"} foot={rows[0]?.name ?? "Nothing sent yet"} />
        <Kpi label="Active schedules" value={active_} foot={`${scheduled.length} saved report${scheduled.length === 1 ? "" : "s"}`} />
        <Kpi label="Needs attention" value={failed.length} foot={failed.length ? "Failed deliveries" : "No failures"} />
      </div>
      <Card className="mt-5 overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={<Mail className="size-5" />}
            title="No deliveries yet"
            detail={active_ ? `${active_} schedule${active_ === 1 ? " is" : "s are"} saved. Deliveries start once an email service is connected; each one will be listed here.` : "Schedule a report to have it emailed regularly."}
          />
        ) : (
          <table className="w-full text-xs whitespace-nowrap">
            <thead>
              <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                <th className="h-10 px-4 font-medium">Sent</th>
                <th className="px-3 font-medium">Report</th>
                <th className="px-3 font-medium">Recipients</th>
                <th className="px-3 font-medium">Rows</th>
                <th className="px-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ d, name }) => (
                <tr key={d.id} className="border-b border-line-soft">
                  <td className="h-11 px-4 text-ink">{when(d.createdAt)}</td>
                  <td className="px-3 text-ink">{name}</td>
                  <td className="px-3 text-ink">{d.recipients}</td>
                  <td className="px-3 text-ink">{d.rows ?? "—"}</td>
                  <td className="px-4">
                    <Badge tone={d.status === "delivered" ? "success" : "danger"}>{d.status === "delivered" ? "Delivered" : `Failed${d.error ? ` · ${d.error}` : ""}`}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
