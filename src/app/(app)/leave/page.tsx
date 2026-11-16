import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Leave" };

export default async function LeavePage() {
  await requireRole("manager");
  return (
    <>
      <PageHeader title="Leave" />
      <ComingSoon title="Leave management" items={["Approve or decline leave requests", "Balances read from the payroll provider", "Team leave calendar", "Leave types (admin)"]} />
    </>
  );
}
