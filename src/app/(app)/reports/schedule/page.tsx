import { asc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { reportSchedules, sites } from "@/db/schema";
import { isReportType, REPORTS } from "@/lib/reports";
import { requireRole } from "@/lib/auth/session";
import { deleteSchedule } from "../actions";
import { ScheduleForm } from "./schedule-form";

export const metadata = { title: "Schedule report" };

/** Figma P3: create or edit a saved / scheduled report. */
export default async function SchedulePage({ searchParams }: PageProps<"/reports/schedule">) {
  const { active } = await requireRole("manager");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const id = /^[0-9a-f-]{36}$/.test(str("id")) ? str("id") : null;
  const [siteRows, existing] = await withTenant(active.tenantId, (tx) =>
    sequential([tx.select({ id: sites.id, name: sites.name }).from(sites).orderBy(asc(sites.name)), id ? tx.select().from(reportSchedules).where(eq(reportSchedules.id, id)) : Promise.resolve([])]),
  );
  const s = existing[0];
  const type = s?.type ?? (isReportType(str("type")) ? str("type") : "timesheet");
  const siteName = siteRows.find((x) => x.id === (s?.filters.site ?? str("site")))?.name;

  return (
    <>
      <PageHeader title={s ? "Edit report" : "Schedule report"} meta={`${REPORTS[type as keyof typeof REPORTS].title} · ${siteName ?? "all sites"}`} />
      <ScheduleForm
        sites={siteRows}
        initial={
          s
            ? { id: s.id, name: s.name, type: s.type, site: s.filters.site ?? "", verify: s.filters.verify ?? "", frequency: s.frequency, sendAt: s.sendAt, recipients: s.recipients.join(", ") }
            : {
                name: `${REPORTS[type as keyof typeof REPORTS].title} · ${siteName ?? "all sites"}`,
                type,
                site: str("site"),
                verify: str("verify"),
                frequency: "weekly:1",
                sendAt: "07:00",
                recipients: "",
              }
        }
        del={
          s ? (
            <button formAction={deleteSchedule.bind(null, s.id)} formNoValidate className="text-xs font-medium text-danger hover:underline">
              Delete report
            </button>
          ) : null
        }
      />
    </>
  );
}
