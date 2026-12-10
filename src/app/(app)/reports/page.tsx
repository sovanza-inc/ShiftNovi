import { desc } from "drizzle-orm";
import { AlarmClock, Banknote, CalendarCheck, ChartNoAxesCombined, CircleAlert, ClipboardCheck, ClipboardList, Clock3, Factory, FileText, MapPin, Receipt, ScanFace, ShieldCheck, UserX, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Badge, buttonClass, Card, cn, EmptyState, Notice, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { reportDeliveries, reportSchedules, tenants } from "@/db/schema";
import { planHas, planOf } from "@/lib/nav";
import { isModuleReport, MODULE_REPORTS, REPORTS, type ReportType } from "@/lib/reports";
import { requireRole } from "@/lib/auth/session";
import { frequencyLabel, reportHref } from "./shared";

export const metadata = { title: "Reports" };

const icons: Record<ReportType, LucideIcon> = {
  timesheet: Clock3,
  attendance: ScanFace,
  leave: CalendarCheck,
  labour: ChartNoAxesCombined,
  documents: FileText,
  late: AlarmClock,
  absent: UserX,
  missing: CircleAlert,
  payroll: Banknote,
  forms: ClipboardList,
  expenses: Receipt,
  mileage: MapPin,
  production: Factory,
  tasks: ClipboardCheck,
};

/** Figma P1: report library and saved / scheduled reports. */
export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const { active } = await requireRole("manager");
  const sp = await searchParams;
  const [saved, deliveries, [tenant]] = await withTenant(active.tenantId, (tx) =>
    sequential([
      tx.select().from(reportSchedules).orderBy(desc(reportSchedules.createdAt)),
      tx.select().from(reportDeliveries).orderBy(desc(reportDeliveries.createdAt)).limit(200),
      tx.select({ plan: tenants.planCode }).from(tenants),
    ]),
  );
  // Reports for optional modules only appear when the plan includes the module.
  const visible = (Object.keys(REPORTS) as ReportType[]).filter((t) => !isModuleReport(t) || planHas(planOf(tenant?.plan), MODULE_REPORTS[t].module));

  return (
    <>
      <PageHeader
        title="Reports"
        meta="Attendance, labour and leave data for your workspace."
        actions={
          <Link href="/reports/deliveries" className={buttonClass.secondary}>
            Delivery log
          </Link>
        }
      />
      {sp.saved === "1" && <Notice>Report saved.</Notice>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {visible.map((t) => {
          const Icon = icons[t];
          return (
            <Link key={t} href={`/reports/${t}`} className="group">
              <Card className="h-full p-5 transition group-hover:border-primary/40 group-hover:shadow-md">
                <Icon className="size-5 text-navy" strokeWidth={1.75} />
                <p className="mt-3 text-[15px] font-semibold text-ink">{REPORTS[t].title}</p>
                <p className="mt-1 text-xs leading-5 text-subtle">{REPORTS[t].description}</p>
              </Card>
            </Link>
          );
        })}
      </div>

      <div className="mt-8 mb-3 flex items-center">
        <h2 className="text-[17px] font-semibold">Saved and scheduled reports</h2>
        <span className="flex-1" />
        <Link href="/reports/schedule" className={buttonClass.secondary}>
          Create schedule
        </Link>
      </div>
      <Card className="overflow-hidden">
        {saved.length === 0 ? (
          <EmptyState icon={<ChartNoAxesCombined className="size-5" />} title="No saved reports" detail="Open a report, set its filters and choose “Schedule report” to keep it here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">
                  <th className="h-10 px-4 font-medium">Report</th>
                  <th className="px-3 font-medium">Type</th>
                  <th className="px-3 font-medium">Schedule</th>
                  <th className="px-3 font-medium">Format</th>
                  <th className="px-3 font-medium">Last delivery</th>
                  <th className="px-4 font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {saved.map((s) => {
                  const last = deliveries.find((d) => d.scheduleId === s.id);
                  return (
                    <tr key={s.id} className="border-b border-line-soft">
                      <td className="px-4 py-2.5">
                        <span className="block text-[13px] font-medium text-ink">{s.name}</span>
                        <span className="block text-[11px] text-subtle">{s.recipients.length ? `${s.recipients.length} recipient${s.recipients.length === 1 ? "" : "s"}` : "No recipients"}</span>
                      </td>
                      <td className="px-3 text-ink">{REPORTS[s.type].title}</td>
                      <td className="px-3 text-ink">{frequencyLabel(s.frequency, s.sendAt)}</td>
                      <td className="px-3 text-ink">CSV</td>
                      <td className="px-3">
                        {last ? (
                          <Badge tone={last.status === "delivered" ? "success" : "danger"}>{last.status === "delivered" ? "Delivered" : "Failed"}</Badge>
                        ) : (
                          <Badge tone="neutral">{s.frequency === "none" ? "—" : "Not sent yet"}</Badge>
                        )}
                      </td>
                      <td className="px-4">
                        <span className="flex gap-2">
                          <Link href={reportHref(s.type, s.filters)} className={cn(buttonClass.secondary, "h-8 text-xs")}>
                            Open
                          </Link>
                          <Link href={`/reports/schedule?id=${s.id}`} className={cn(buttonClass.secondary, "h-8 text-xs")}>
                            Edit
                          </Link>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card className="mt-4 flex flex-wrap items-center gap-3 p-4 text-xs">
        <ShieldCheck className="size-4 text-navy" />
        <span className="font-semibold text-ink">Exports respect your access</span>
        <span className="flex-1" />
        <span className="text-subtle">Only your workspace’s sites and employee records are included.</span>
      </Card>
    </>
  );
}
