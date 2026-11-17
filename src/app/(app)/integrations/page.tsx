import { ComingSoon, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth/session";

export const metadata = { title: "Integrations" };

export default async function IntegrationsPage() {
  await requireRole("admin");
  return (
    <>
      <PageHeader title="Integrations" />
      <ComingSoon
        title="Integrations"
        items={["BioTime Cloud connection and sync log", "Xero, QuickBooks and MYOB payroll connections (OAuth)", "Employee and earnings-type mapping", "Export history with re-send"]}
      />
    </>
  );
}
