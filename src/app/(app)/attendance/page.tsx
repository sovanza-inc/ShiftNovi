import { PunchTable } from "@/components/punch-table";
import { Card, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { startOfToday } from "@/lib/format";
import { todaysPunches } from "@/lib/queries";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Attendance" };

export default async function AttendancePage() {
  const { active } = await requireRole("manager");
  const rows = await withTenant(active.tenantId, (tx) => todaysPunches(tx, startOfToday(), { limit: 200 }));

  return (
    <>
      <PageHeader title="Attendance" meta="Every punch recorded today, from site terminals and the mobile app." />
      <Card>
        <PunchTable rows={rows} />
      </Card>
    </>
  );
}
