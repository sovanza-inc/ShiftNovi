import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Reports" };

export default async function ReportsPage() {
  await requireRole("manager");
  return (
    <>
      <PageHeader title="Reports" />
      <ComingSoon title="Reports & exports" items={["Timesheet, attendance, leave and labour cost reports", "Filters and PDF / Excel / CSV export", "Scheduled email reports with a delivery log"]} />
    </>
  );
}
