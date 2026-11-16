import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";

export const metadata = { title: "My timesheets" };

export default async function MeTimesheetsPage() {
  await requireRole("employee");
  return (
    <>
      <PageHeader title="My timesheets" />
      <ComingSoon title="My timesheets" items={["Every punch this pay period, from the terminal or your phone"]} />
    </>
  );
}
