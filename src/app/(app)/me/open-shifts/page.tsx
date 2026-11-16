import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Open shifts" };

export default async function OpenShiftsPage() {
  await requireRole("employee");
  return (
    <>
      <PageHeader title="Open shifts" />
      <ComingSoon title="Open shifts" items={["Shifts at your sites that need someone","Claim a shift; your manager approves it"]} />
    </>
  );
}