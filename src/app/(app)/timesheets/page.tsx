import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";

export const metadata = { title: "Timesheets" };

export default async function TimesheetsPage() {
  await requireRole("manager");
  return (
    <>
      <PageHeader title="Timesheets" />
      <ComingSoon title="Timesheets & approvals" items={["Timesheets built from punches and rostered shifts", "Punch exceptions: missing clock-out, duplicates, weak verification", "Edit with a required reason, logged to the audit trail", "Approve and lock the pay period", "Send approved hours and leave to Xero, QuickBooks or MYOB"]} />
    </>
  );
}
