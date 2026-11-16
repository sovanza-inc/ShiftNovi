import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Leave" };

export default async function MeLeavePage() {
  await requireRole("employee");
  return (
    <>
      <PageHeader title="Leave" />
      <ComingSoon title="Leave" items={["Balances from payroll", "Request leave, with roster clash warnings"]} />
    </>
  );
}
