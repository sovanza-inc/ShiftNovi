import { PunchTable } from "@/components/attendance/punch-table";
import { Card, PageHeader } from "@/components/ui";
import { withTenant } from "@/db";
import { todaysPunches } from "@/lib/attendance/queries";
import { requireRole } from "@/lib/auth/session";
import { startOfToday } from "@/lib/dates";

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
